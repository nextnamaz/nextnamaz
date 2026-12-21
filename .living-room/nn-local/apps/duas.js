/*
 * Duas: short duas for a child's day, each with a little picture, the Arabic,
 * how it is said, and what it means in Bosnian (the default) or English.
 * Tap Listen to hear it recited.
 *
 * Texts. The hadith duas are as printed in Hisn al-Muslim (Sa'id al-Qahtani),
 * taken from hisnmuslim.com's own API (www.hisnmuslim.com/api/ar/<chapter>.json),
 * with the hadith collection and number noted on each. The Qur'anic duas are
 * the words of the ayah as in the Tanzil / Quran.com text. Bosnian meanings:
 * 17:24 is Besim Korkut's, 20:114 Mustafa Mlivo's; the rest are plain, faithful
 * renderings for children.
 *
 * Recitation: Shaykh Mahmoud Khalil al-Husary, from everyayah.com. The clips
 * are kept on the Pi, so they play without the internet:
 *
 *   media/duas/<id>.mp3   parents (17:24), ride (43:13-14), know (20:114):
 *     his teaching recitation (Husary_Muallim_128kbps/<sss><aaa>.mp3), cut to
 *     the words of the dua with Quran.com's word timings for those very files
 *     (recitation 12), checked against the quiet between words.
 *     calm: his isti'adha (Husary_128kbps/audhubillah.mp3), whole.
 *     Each clip: silence trimmed, loudness set to -18 LUFS, 64 kbps mono.
 *
 *   If a clip is missing on the Pi, the same words are streamed from
 *   everyayah.com instead (the cut times are kept below).
 *
 * The hadith duas have no recording yet: no clean recitation of just the dua
 * by a known qari, free to keep on the Pi, was found. Their page says so
 * instead of playing something odd.
 *
 * Speech only, no music. One <audio> per file, kept a while so a dua heard
 * again costs no download; nothing retries by itself. Offline or refused: a
 * calm note, and the words stay on screen.
 */
(() => {
  'use strict';

  const QURAN = 'https://everyayah.com/data/Husary_Muallim_128kbps/';
  // The clips kept on the Pi: nn-local/media/duas/<id>.mp3, next to apps/.
  const MEDIA = new URL('../media/duas/', (document.currentScript && document.currentScript.src) || location.href).href;
  const STALL_MS = 15000;
  const LOCAL_STALL_MS = 6000;
  const KEEP_PLAYERS = 4;
  const PER_PAGE = 8;

  const C = {
    bg: '#1f3a3a',
    cream: '#fbf3e2',
    paper: '#fcf6e8',
    ink: '#291e13',
    muted: '#6c5a45',
    teal: '#1e6b60',
    saffron: '#f2b33d',
    saffronDeep: '#b9821f',
    saffronInk: '#3b2a08',
  };

  // ------------------------------------------------------------ scenes --
  // Little flat pictures, 240 x 180, drawn for this app.

  const SKIN = '#d9a77c';
  const hands = (y = 0) =>
    [0, 1]
      .map((side) => {
        const x = side ? 132 : 60;
        const f = side ? [x + 6, x + 18, x + 30, x + 42] : [x + 4, x + 16, x + 28, x + 40];
        return (
          `<rect x="${x}" y="${108 + y}" width="48" height="46" rx="16" fill="${SKIN}"/>` +
          f.map((fx, k) => `<rect x="${fx}" y="${(k === 0 || k === 3 ? 84 : 76) + y}" width="10" height="${k === 0 || k === 3 ? 40 : 46}" rx="5" fill="${SKIN}"/>`).join('') +
          `<rect x="${side ? x + 40 : x - 4}" y="${112 + y}" width="12" height="28" rx="6" fill="${SKIN}" transform="rotate(${side ? 24 : -24} ${x + (side ? 46 : 2)} ${126 + y})"/>` +
          `<rect x="${x - 2}" y="${150 + y}" width="52" height="30" rx="6" fill="#2f6fa0"/>`
        );
      })
      .join('');
  const heart = (cx, cy, s, fill) =>
    `<path d="M${cx} ${cy + 9 * s}C${cx - 2 * s} ${cy + 7 * s} ${cx - 12 * s} ${cy + 1 * s} ${cx - 12 * s} ${cy - 5 * s}C${cx - 12 * s} ${cy - 10 * s} ${cx - 8 * s} ${cy - 13 * s} ${cx - 4.5 * s} ${cy - 13 * s}C${cx - 2 * s} ${cy - 13 * s} ${cx} ${cy - 11 * s} ${cx} ${cy - 9 * s}C${cx} ${cy - 11 * s} ${cx + 2 * s} ${cy - 13 * s} ${cx + 4.5 * s} ${cy - 13 * s}C${cx + 8 * s} ${cy - 13 * s} ${cx + 12 * s} ${cy - 10 * s} ${cx + 12 * s} ${cy - 5 * s}C${cx + 12 * s} ${cy + 1 * s} ${cx + 2 * s} ${cy + 7 * s} ${cx} ${cy + 9 * s}Z" fill="${fill}"/>`;
  const house = (x, door, win) =>
    `<path d="M${x} 92L${x + 50} 52L${x + 100} 92Z" fill="#c4603e"/>` +
    `<rect x="${x + 10}" y="90" width="80" height="62" fill="#fcf6e8"/>` +
    `<rect x="${x + 22}" y="104" width="22" height="20" rx="3" fill="${win}"/>` +
    door;

  const SCENES = {
    wake:
      '<rect width="240" height="180" fill="#f7dfba"/>' +
      [-60, -30, 0, 30, 60].map((a) => `<rect x="117" y="44" width="6" height="18" rx="3" fill="#e9a33a" transform="rotate(${a} 120 128)"/>`).join('') +
      '<circle cx="120" cy="128" r="44" fill="#f2b33d"/>' +
      '<path d="M0 126Q60 104 120 122T240 114V180H0Z" fill="#3f8f62"/><path d="M0 150Q80 130 160 148T240 142V180H0Z" fill="#2f7553"/>',
    sleep:
      '<rect width="240" height="180" fill="#23305a"/>' +
      '<path d="M190 20a26 26 0 1 0 24 38a21 21 0 1 1-24-38Z" fill="#fcf6e8"/>' +
      [[40, 30], [84, 18], [130, 40], [60, 58], [150, 16]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6" fill="#fcf6e8"/>`).join('') +
      '<rect x="30" y="86" width="16" height="74" rx="5" fill="#8a4a2e"/><rect x="40" y="118" width="170" height="28" rx="8" fill="#a85a36"/>' +
      '<rect x="50" y="100" width="46" height="22" rx="11" fill="#fcf6e8"/><path d="M90 108h112a10 10 0 0 1 10 10v12H90Z" fill="#2f6fa0"/>' +
      '<rect x="50" y="144" width="10" height="20" rx="3" fill="#8a4a2e"/><rect x="196" y="144" width="10" height="20" rx="3" fill="#8a4a2e"/>',
    dress:
      '<rect width="240" height="180" fill="#e6efe8"/>' +
      '<rect x="0" y="150" width="240" height="30" fill="#cfdcd2"/>' +
      '<path d="M120 46v-8a8 8 0 1 1 8-8" fill="none" stroke="#6c5a45" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M120 46L80 66H160Z" fill="none" stroke="#6c5a45" stroke-width="4" stroke-linejoin="round"/>' +
      '<path d="M92 62L66 74L52 104L72 112L82 98V158H158V98L168 112L188 104L174 74L148 62Q120 80 92 62Z" fill="#1e6b60"/>' +
      '<rect x="114" y="84" width="12" height="12" rx="6" fill="#fcf6e8"/><rect x="114" y="110" width="12" height="12" rx="6" fill="#fcf6e8"/>',
    eat:
      '<rect width="240" height="180" fill="#f3e3c8"/><rect x="0" y="118" width="240" height="62" fill="#c98b57"/>' +
      '<ellipse cx="120" cy="122" rx="74" ry="26" fill="#fcf6e8"/><ellipse cx="120" cy="120" rx="52" ry="17" fill="#efe2c6"/>' +
      '<circle cx="104" cy="114" r="12" fill="#c4603e"/><circle cx="128" cy="112" r="10" fill="#3f8f62"/><circle cx="142" cy="120" r="8" fill="#f2b33d"/><circle cx="116" cy="124" r="8" fill="#e9a33a"/>' +
      '<rect x="206" y="92" width="8" height="66" rx="4" fill="#9aa3a6"/><ellipse cx="210" cy="90" rx="10" ry="15" fill="#9aa3a6"/>' +
      '<rect x="26" y="96" width="8" height="62" rx="4" fill="#9aa3a6"/>' + [22, 28, 34].map((x) => `<rect x="${x}" y="74" width="4" height="26" rx="2" fill="#9aa3a6"/>`).join(''),
    full:
      '<rect width="240" height="180" fill="#f3e3c8"/><rect x="0" y="118" width="240" height="62" fill="#c98b57"/>' +
      '<ellipse cx="104" cy="126" rx="66" ry="22" fill="#fcf6e8"/><ellipse cx="104" cy="124" rx="46" ry="14" fill="#efe2c6"/>' +
      '<rect x="74" y="118" width="64" height="7" rx="3.5" fill="#9aa3a6" transform="rotate(-14 106 121)"/>' +
      '<rect x="172" y="76" width="40" height="56" rx="6" fill="#2f6fa0"/><path d="M212 88a12 12 0 0 1 0 28" fill="none" stroke="#2f6fa0" stroke-width="6"/>' +
      heart(120, 48, 1.6, '#c4603e'),
    out:
      '<rect width="240" height="180" fill="#cfe3ef"/><circle cx="196" cy="40" r="20" fill="#f2b33d"/>' +
      '<rect x="0" y="150" width="240" height="30" fill="#3f8f62"/>' +
      house(20, '<rect x="60" y="112" width="24" height="40" fill="#5a3a22"/><path d="M84 112L100 118V158L84 152Z" fill="#8a5a36"/>', '#cfe3ef') +
      '<path d="M84 152L150 180H200L100 152Z" fill="#e8d3a6"/>',
    home:
      '<rect width="240" height="180" fill="#f0a66a"/><circle cx="196" cy="70" r="22" fill="#f7d28a"/>' +
      '<path d="M0 140Q80 126 240 138V180H0Z" fill="#3f6f52"/>' +
      house(70, '<rect x="114" y="112" width="24" height="40" rx="2" fill="#8a5a36"/><circle cx="133" cy="133" r="2.5" fill="#f2b33d"/>', '#f2b33d'),
    masjid:
      '<rect width="240" height="180" fill="#cfe3ef"/><rect x="0" y="156" width="240" height="24" fill="#3f8f62"/>' +
      '<rect x="166" y="46" width="18" height="110" fill="#fcf6e8"/><path d="M166 46L175 26L184 46Z" fill="#1e6b60"/><rect x="162" y="78" width="26" height="6" fill="#e3d6b8"/>' +
      '<path d="M64 98A42 42 0 0 1 148 98Z" fill="#1e6b60"/><rect x="104" y="44" width="4" height="14" fill="#1e6b60"/>' +
      '<path d="M106 30a8 8 0 1 0 7 11a6.5 6.5 0 1 1-7-11Z" fill="#f2b33d"/>' +
      '<rect x="52" y="96" width="108" height="60" fill="#fcf6e8"/><path d="M92 156V126a14 14 0 0 1 28 0V156Z" fill="#1e6b60"/>' +
      '<path d="M64 130v-10a6 6 0 0 1 12 0v10Z" fill="#2f6fa0"/><path d="M136 130v-10a6 6 0 0 1 12 0v10Z" fill="#2f6fa0"/>',
    wudu:
      '<rect width="240" height="180" fill="#e4eef2"/>' +
      [0, 1, 2, 3, 4, 5].map((k) => `<rect x="${k * 40}" y="0" width="1.5" height="120" fill="#cddbe0"/>`).join('') +
      '<rect x="0" y="40" width="240" height="1.5" fill="#cddbe0"/><rect x="0" y="80" width="240" height="1.5" fill="#cddbe0"/>' +
      '<rect x="104" y="26" width="18" height="30" rx="4" fill="#9aa3a6"/><path d="M110 46H150a10 10 0 0 1 10 10V64H146V60H110Z" fill="#9aa3a6"/><rect x="98" y="20" width="30" height="10" rx="5" fill="#7d878a"/>' +
      [[153, 80], [151, 100], [155, 118]].map(([x, y]) => `<path d="M${x} ${y - 8}C${x + 5} ${y} ${x + 6} ${y + 4} ${x} ${y + 6}C${x - 6} ${y + 4} ${x - 5} ${y} ${x} ${y - 8}Z" fill="#4a90c2"/>`).join('') +
      '<path d="M70 130H230L218 162H82Z" fill="#fcf6e8"/><rect x="64" y="124" width="172" height="10" rx="5" fill="#e3d6b8"/><ellipse cx="152" cy="140" rx="32" ry="5" fill="#9cc6df"/>',
    parents: '<rect width="240" height="180" fill="#f5dccf"/>' + heart(120, 40, 2, '#c4603e') + heart(78, 46, 0.9, '#e9a33a') + heart(162, 46, 0.9, '#e9a33a') + hands(10),
    ride:
      '<rect width="240" height="180" fill="#d6ebe2"/><path d="M0 110Q60 70 120 100T240 90V180H0Z" fill="#8cc29d"/>' +
      '<rect x="0" y="132" width="240" height="48" fill="#6b7477"/>' + [20, 80, 140, 200].map((x) => `<rect x="${x}" y="154" width="28" height="5" rx="2.5" fill="#fcf6e8"/>`).join('') +
      '<path d="M56 136V116Q56 108 64 106L84 102L98 84Q102 78 110 78H150Q158 78 162 84L174 102L188 106Q196 108 196 116V136Z" fill="#c4603e"/>' +
      '<path d="M104 100L112 88H132V100Z" fill="#cfe3ef"/><path d="M138 100V88H154L162 100Z" fill="#cfe3ef"/>' +
      '<circle cx="88" cy="138" r="13" fill="#291e13"/><circle cx="88" cy="138" r="5" fill="#9aa3a6"/><circle cx="164" cy="138" r="13" fill="#291e13"/><circle cx="164" cy="138" r="5" fill="#9aa3a6"/>',
    book:
      '<rect width="240" height="180" fill="#e9e1f0"/><rect x="0" y="146" width="240" height="34" fill="#cfc2da"/>' +
      '<path d="M120 62Q90 46 46 50V146Q90 142 120 158Z" fill="#fcf6e8"/><path d="M120 62Q150 46 194 50V146Q150 142 120 158Z" fill="#f4ead2"/>' +
      '<rect x="117" y="60" width="6" height="98" fill="#7a4c7c"/>' +
      [76, 92, 108, 124].map((y) => `<rect x="60" y="${y}" width="46" height="4" rx="2" fill="#d9cdb0"/><rect x="134" y="${y}" width="46" height="4" rx="2" fill="#d9cdb0"/>`).join('') +
      '<path d="M120 12L126 22L137 18L133 29L144 35L133 41L137 52L126 48L120 58L114 48L103 52L107 41L96 35L107 29L103 18L114 22Z" fill="#f2b33d"/>',
    sneeze:
      '<rect width="240" height="180" fill="#e2eef0"/><rect x="0" y="146" width="240" height="34" fill="#c9dadd"/>' +
      '<path d="M100 74Q110 40 124 52Q136 30 146 72Z" fill="#fcf6e8"/>' +
      '<rect x="70" y="70" width="104" height="80" rx="10" fill="#1e6b60"/><rect x="100" y="70" width="44" height="10" rx="5" fill="#155247"/>' +
      '<path d="M84 98h76M84 116h76M84 134h76" stroke="#2a8577" stroke-width="5" stroke-linecap="round"/>',
    rain:
      '<rect width="240" height="180" fill="#d4e2ec"/><rect x="0" y="146" width="240" height="34" fill="#6fae7c"/>' +
      '<path d="M66 80a24 24 0 0 1 10-46a32 32 0 0 1 60-6a26 26 0 0 1 38 22a18 18 0 0 1-4 30Z" fill="#fcf6e8"/>' +
      [[80, 100], [110, 96], [140, 104], [170, 98], [96, 122], [126, 120], [156, 126]].map(([x, y]) => `<rect x="${x}" y="${y}" width="5" height="14" rx="2.5" fill="#4a90c2"/>`).join('') +
      '<rect x="118" y="132" width="4" height="18" fill="#2f7553"/><path d="M120 136Q104 126 100 134Q108 142 120 138Z" fill="#3f8f62"/><path d="M120 134Q136 122 141 130Q132 140 120 136Z" fill="#3f8f62"/>',
    calm:
      '<rect width="240" height="180" fill="#dfe7ee"/><circle cx="160" cy="88" r="34" fill="#f2b33d"/>' +
      '<path d="M40 104a22 22 0 0 1 8-42a30 30 0 0 1 56-4a24 24 0 0 1 30 34a16 16 0 0 1-6 12Z" fill="#8a97a6"/>' +
      '<path d="M78 104L66 130H80L72 154L100 120H86L94 104Z" fill="#f7d28a"/>' +
      '<path d="M0 150Q120 136 240 150V180H0Z" fill="#8cc29d"/>',
    gift:
      '<rect width="240" height="180" fill="#f6e1d6"/><rect x="0" y="150" width="240" height="30" fill="#e7c6b4"/>' +
      '<rect x="72" y="86" width="96" height="66" rx="6" fill="#c4603e"/><rect x="64" y="70" width="112" height="22" rx="6" fill="#d8744f"/>' +
      '<rect x="112" y="70" width="16" height="82" fill="#f2b33d"/>' +
      '<path d="M120 70Q96 40 88 58Q86 70 120 70Z" fill="#f2b33d"/><path d="M120 70Q144 40 152 58Q154 70 120 70Z" fill="#f2b33d"/>' +
      heart(48, 52, 0.8, '#c4603e') + heart(194, 44, 1, '#e9a33a'),
  };

  // -------------------------------------------------------------- duas --
  // line: { note?, ar, tr: { bs, en }, m: { bs, en } }
  // audio: null (no recording yet), or { local: true, quran: [[surah, ayah, fromMs, toMs], ...] }
  // or { local: true, url } : media/duas/<id>.mp3 first, the remote words if that is missing

  const DUAS = [
    {
      id: 'wake',
      scene: 'wake',
      c: '#b7642c',
      t: { bs: 'Kad se probudim', en: 'Waking up' },
      lines: [
        {
          ar: 'الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ',
          tr: { bs: 'Elhamdu lillahillezi ahjana ba\'de ma ematena ve ilejhin-nušur.', en: 'Alhamdu lillahil-ladhi ahyana ba\'da ma amatana wa ilayhin-nushur.' },
          m: {
            bs: 'Hvala Allahu, koji nas je oživio nakon što nas je usmrtio (snom), i Njemu je povratak.',
            en: 'All praise is for Allah, who gave us life after He had made us die (in sleep), and to Him is the return.',
          },
        },
      ],
      src: 'Sahih al-Bukhari 6312',
      audio: null, // no clean recording yet (Hisn al-Muslim no. 1)
    },
    {
      id: 'sleep',
      scene: 'sleep',
      c: '#2f4f8a',
      t: { bs: 'Prije spavanja', en: 'Before sleep' },
      lines: [
        {
          ar: 'بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا',
          tr: { bs: 'Bismike Allahumme emutu ve ahja.', en: 'Bismika Allahumma amutu wa ahya.' },
          m: { bs: 'S Tvojim imenom, Allahu, umirem i oživljavam.', en: 'In Your name, O Allah, I die and I live.' },
        },
      ],
      src: 'Sahih al-Bukhari 6324',
      audio: null, // no clean recording yet (Hisn al-Muslim no. 105)
    },
    {
      id: 'dress',
      scene: 'dress',
      c: '#1e6b60',
      t: { bs: 'Kad se oblačim', en: 'Getting dressed' },
      lines: [
        {
          ar: 'الْحَمْدُ لِلَّهِ الَّذِي كَسَانِي هَذَا (الثَّوْبَ) وَرَزَقَنِيهِ مِنْ غَيْرِ حَوْلٍ مِنِّي وَلَا قُوَّةٍ',
          tr: {
            bs: 'Elhamdu lillahillezi kesani haza (es-sevbe) ve rezekanihi min gajri havlin minni ve la kuvveh.',
            en: 'Alhamdu lillahil-ladhi kasani hadha (ath-thawba) wa razaqanihi min ghayri hawlin minni wa la quwwah.',
          },
          m: {
            bs: 'Hvala Allahu, koji me odjenuo ovim (odijelom) i darovao mi ga, bez ikakve moje snage i moći.',
            en: 'All praise is for Allah, who clothed me with this (garment) and gave it to me, with no power or might from me.',
          },
        },
      ],
      src: 'Sunan Abi Dawud 4023',
      audio: null, // no clean recording yet (Hisn al-Muslim no. 5)
    },
    {
      id: 'eat',
      scene: 'eat',
      c: '#b7642c',
      t: { bs: 'Prije jela', en: 'Before eating' },
      lines: [
        {
          ar: 'بِسْمِ اللَّهِ',
          tr: { bs: 'Bismillah.', en: 'Bismillah.' },
          m: { bs: 'U ime Allaha.', en: 'In the name of Allah.' },
        },
        {
          note: { bs: 'Ako zaboraviš na početku, reci:', en: 'If you forget at the start, say:' },
          ar: 'بِسْمِ اللَّهِ فِي أَوَّلِهِ وَآخِرِهِ',
          tr: { bs: 'Bismillahi fi evvelihi ve ahirihi.', en: 'Bismillahi fi awwalihi wa akhirihi.' },
          m: { bs: 'U ime Allaha, na početku i na kraju.', en: 'In the name of Allah, at its beginning and its end.' },
        },
      ],
      src: 'Sunan Abi Dawud 3767, Jami\' at-Tirmidhi 1858',
      audio: null, // no clean recording yet (Hisn al-Muslim no. 178)
    },
    {
      id: 'full',
      scene: 'full',
      c: '#2f6fa0',
      t: { bs: 'Poslije jela', en: 'After eating' },
      lines: [
        {
          ar: 'الْحَمْدُ لِلَّهِ الَّذِي أَطْعَمَنِي هَذَا وَرَزَقَنِيهِ مِنْ غَيْرِ حَوْلٍ مِنِّي وَلَا قُوَّةٍ',
          tr: {
            bs: 'Elhamdu lillahillezi et\'ameni haza ve rezekanihi min gajri havlin minni ve la kuvveh.',
            en: 'Alhamdu lillahil-ladhi at\'amani hadha wa razaqanihi min ghayri hawlin minni wa la quwwah.',
          },
          m: {
            bs: 'Hvala Allahu, koji me nahranio ovim i darovao mi ga, bez ikakve moje snage i moći.',
            en: 'All praise is for Allah, who fed me this and gave it to me, with no power or might from me.',
          },
        },
      ],
      src: 'Sunan Abi Dawud 4023, Jami\' at-Tirmidhi 3458',
      audio: null, // no clean recording yet (Hisn al-Muslim no. 180)
    },
    {
      id: 'out',
      scene: 'out',
      c: '#3f7f5a',
      t: { bs: 'Kad izlazim iz kuće', en: 'Leaving home' },
      lines: [
        {
          ar: 'بِسْمِ اللَّهِ، تَوَكَّلْتُ عَلَى اللَّهِ، وَلَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ',
          tr: {
            bs: 'Bismillahi, tevekkeltu \'alallahi, ve la havle ve la kuvvete illa billah.',
            en: 'Bismillah, tawakkaltu \'alallah, wa la hawla wa la quwwata illa billah.',
          },
          m: {
            bs: 'U ime Allaha, oslanjam se na Allaha, i nema snage ni moći osim s Allahom.',
            en: 'In the name of Allah, I trust in Allah, and there is no power and no might except with Allah.',
          },
        },
      ],
      src: 'Sunan Abi Dawud 5095, Jami\' at-Tirmidhi 3426',
      audio: null, // no clean recording yet (Hisn al-Muslim no. 16)
    },
    {
      id: 'home',
      scene: 'home',
      c: '#b7642c',
      t: { bs: 'Kad ulazim u kuću', en: 'Coming home' },
      lines: [
        {
          ar: 'بِسْمِ اللَّهِ وَلَجْنَا، وَبِسْمِ اللَّهِ خَرَجْنَا، وَعَلَى اللَّهِ رَبِّنَا تَوَكَّلْنَا',
          tr: {
            bs: 'Bismillahi veledžna, ve bismillahi haredžna, ve \'alallahi rabbina tevekkelna.',
            en: 'Bismillahi walajna, wa bismillahi kharajna, wa \'alallahi rabbina tawakkalna.',
          },
          m: {
            bs: 'U ime Allaha ulazimo, u ime Allaha izlazimo, i na Allaha, našeg Gospodara, se oslanjamo.',
            en: 'In the name of Allah we come in, in the name of Allah we go out, and upon Allah, our Lord, we rely.',
          },
        },
        {
          note: { bs: 'Zatim:', en: 'Then:' },
          ar: 'ثُمَّ لِيُسَلِّمْ عَلَى أَهْلِهِ',
          tr: { bs: 'Summe li-jusellim \'ala ehlihi.', en: 'Thumma li-yusallim \'ala ahlihi.' },
          m: { bs: 'Zatim neka nazove selam svojim ukućanima.', en: 'Then let him greet his family with salam.' },
        },
      ],
      src: 'Sunan Abi Dawud 5096',
      audio: null, // no clean recording yet (Hisn al-Muslim no. 18)
    },
    {
      id: 'masjid',
      scene: 'masjid',
      c: '#1e6b60',
      t: { bs: 'Kad ulazim u džamiju', en: 'Entering the masjid' },
      lines: [
        {
          note: { bs: 'Uđi desnom nogom i reci:', en: 'Step in with your right foot and say:' },
          ar: 'أَعُوذُ بِاللَّهِ الْعَظِيمِ، وَبِوَجْهِهِ الْكَرِيمِ، وَسُلْطَانِهِ الْقَدِيمِ، مِنَ الشَّيْطَانِ الرَّجِيمِ',
          tr: {
            bs: 'E\'uzu billahil-\'azim, ve bi vedžhihil-kerim, ve sultanihil-kadim, mineš-šejtanir-radžim.',
            en: 'A\'udhu billahil-\'azim, wa bi-wajhihil-karim, wa sultanihil-qadim, minash-shaytanir-rajim.',
          },
          m: {
            bs: 'Utječem se Allahu Veličanstvenom, Njegovom plemenitom licu i Njegovoj vječnoj vlasti, od prokletog šejtana.',
            en: 'I seek refuge in Allah the Magnificent, in His noble Face and His eternal authority, from Satan the outcast.',
          },
        },
        {
          ar: 'بِسْمِ اللَّهِ، وَالصَّلَاةُ وَالسَّلَامُ عَلَى رَسُولِ اللَّهِ',
          tr: { bs: 'Bismillahi, ves-salatu ves-selamu \'ala resulillah.', en: 'Bismillah, was-salatu was-salamu \'ala rasulillah.' },
          m: {
            bs: 'U ime Allaha, i neka su salavat i selam na Allahovog Poslanika.',
            en: 'In the name of Allah, and blessings and peace be upon the Messenger of Allah.',
          },
        },
        {
          ar: 'اللَّهُمَّ افْتَحْ لِي أَبْوَابَ رَحْمَتِكَ',
          tr: { bs: 'Allahummeftah li ebvabe rahmetik.', en: 'Allahumma-ftah li abwaba rahmatik.' },
          m: { bs: 'Allahu, otvori mi vrata Svoje milosti.', en: 'O Allah, open for me the doors of Your mercy.' },
        },
      ],
      src: 'Sunan Abi Dawud 466, Sahih Muslim 713',
      audio: null, // no clean recording yet (Hisn al-Muslim no. 20)
    },
    {
      id: 'wudu',
      scene: 'wudu',
      c: '#2f6fa0',
      t: { bs: 'Poslije abdesta', en: 'After wudu' },
      lines: [
        {
          ar: 'أَشْهَدُ أَنْ لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، وَأَشْهَدُ أَنَّ مُحَمَّدًا عَبْدُهُ وَرَسُولُهُ',
          tr: {
            bs: 'Ešhedu en la ilahe illallahu vahdehu la šerike leh, ve ešhedu enne Muhammeden \'abduhu ve resuluh.',
            en: 'Ash-hadu an la ilaha illallahu wahdahu la sharika lah, wa ash-hadu anna Muhammadan \'abduhu wa rasuluh.',
          },
          m: {
            bs: 'Svjedočim da nema boga osim Allaha, Jedinog, Koji nema sudruga, i svjedočim da je Muhammed Njegov rob i Poslanik.',
            en: 'I bear witness that there is no god but Allah alone, with no partner, and I bear witness that Muhammad is His servant and Messenger.',
          },
        },
      ],
      src: 'Sahih Muslim 234',
      audio: null, // no clean recording yet (Hisn al-Muslim no. 13)
    },
    {
      id: 'parents',
      scene: 'parents',
      c: '#b8475a',
      t: { bs: 'Za roditelje', en: 'For my parents' },
      lines: [
        {
          ar: 'رَبِّ ارْحَمْهُمَا كَمَا رَبَّيَانِي صَغِيرًا',
          tr: { bs: 'Rabbirhamhuma kema rabbejani sagira.', en: 'Rabbir-hamhuma kama rabbayani saghira.' },
          m: {
            bs: 'Gospodaru moj, smiluj im se, oni su mene, kad sam bio dijete, njegovali!',
            en: 'My Lord, have mercy upon them as they brought me up when I was small.',
          },
        },
      ],
      src: "Qur'an 17:24, al-Isra'",
      audio: { local: true, quran: [[17, 24, 7450, 15560]] },
    },
    {
      id: 'ride',
      scene: 'ride',
      c: '#b7642c',
      t: { bs: 'Na putovanju', en: 'Travelling' },
      lines: [
        {
          ar: 'سُبْحَانَ الَّذِي سَخَّرَ لَنَا هَٰذَا وَمَا كُنَّا لَهُ مُقْرِنِينَ، وَإِنَّا إِلَىٰ رَبِّنَا لَمُنْقَلِبُونَ',
          tr: {
            bs: 'Subhanellezi sehhare lena haza ve ma kunna lehu mukrinin, ve inna ila rabbina le-munkalibun.',
            en: 'Subhanal-ladhi sakhkhara lana hadha wa ma kunna lahu muqrinin, wa inna ila rabbina la-munqalibun.',
          },
          m: {
            bs: 'Slavljen neka je Onaj koji nam je ovo potčinio, a mi to sami ne bismo mogli, i mi ćemo se, zaista, svome Gospodaru vratiti.',
            en: 'Glory be to Him who has made this serve us, for we could not have done it ourselves, and to our Lord we will surely return.',
          },
        },
      ],
      // Said on mounting a ride (Abu Dawud 2602, Tirmidhi 3446) and setting out on a journey (Muslim 1342).
      src: "Qur'an 43:13-14, az-Zukhruf · Sahih Muslim 1342",
      audio: { local: true, quran: [[43, 13, 17660, 26160], [43, 14, 190, 6580]] },
    },
    {
      id: 'know',
      scene: 'book',
      c: '#7a4c7c',
      t: { bs: 'Za znanje', en: 'For knowledge' },
      lines: [
        {
          ar: 'رَبِّ زِدْنِي عِلْمًا',
          tr: { bs: 'Rabbi zidni \'ilma.', en: 'Rabbi zidni \'ilma.' },
          m: { bs: 'Gospodaru moj, uvećaj mi znanje!', en: 'My Lord, increase me in knowledge.' },
        },
      ],
      src: "Qur'an 20:114, Ta-Ha",
      audio: { local: true, quran: [[20, 114, 24850, 28490]] },
    },
    {
      id: 'sneeze',
      scene: 'sneeze',
      c: '#1e6b60',
      t: { bs: 'Kad kihnem', en: 'Sneezing' },
      lines: [
        {
          note: { bs: 'Kad kihneš, reci:', en: 'When you sneeze, say:' },
          ar: 'الْحَمْدُ لِلَّهِ',
          tr: { bs: 'Elhamdu lillah.', en: 'Alhamdu lillah.' },
          m: { bs: 'Hvala Allahu.', en: 'All praise is for Allah.' },
        },
        {
          note: { bs: 'Ko te čuje, kaže:', en: 'Whoever hears you says:' },
          ar: 'يَرْحَمُكَ اللَّهُ',
          tr: { bs: 'Jerhamukellah.', en: 'Yarhamukallah.' },
          m: { bs: 'Allah ti se smilovao.', en: 'May Allah have mercy on you.' },
        },
        {
          note: { bs: 'A ti odgovoriš:', en: 'And you answer:' },
          ar: 'يَهْدِيكُمُ اللَّهُ وَيُصْلِحُ بَالَكُمْ',
          tr: { bs: 'Jehdikumullahu ve juslihu balekum.', en: 'Yahdikumullahu wa yuslihu balakum.' },
          m: { bs: 'Allah vas uputio i popravio vam stanje.', en: 'May Allah guide you and set your affairs right.' },
        },
      ],
      src: 'Sahih al-Bukhari 6224',
      audio: null, // no clean recording yet (Hisn al-Muslim no. 188)
    },
    {
      id: 'rain',
      scene: 'rain',
      c: '#2f6fa0',
      t: { bs: 'Kad pada kiša', en: 'When it rains' },
      lines: [
        {
          ar: 'اللَّهُمَّ صَيِّبًا نَافِعًا',
          tr: { bs: 'Allahumme sajjiben nafi\'a.', en: 'Allahumma sayyiban nafi\'a.' },
          m: { bs: 'Allahu, neka bude obilna i korisna kiša.', en: 'O Allah, let it be a plentiful, helpful rain.' },
        },
      ],
      src: 'Sahih al-Bukhari 1032',
      audio: null, // no clean recording yet (Hisn al-Muslim no. 172)
    },
    {
      id: 'calm',
      scene: 'calm',
      c: '#5a6b7c',
      t: { bs: 'Kad se naljutim', en: 'When I am angry' },
      lines: [
        {
          ar: 'أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ',
          tr: { bs: 'E\'uzu billahi mineš-šejtanir-radžim.', en: 'A\'udhu billahi minash-shaytanir-rajim.' },
          m: { bs: 'Utječem se Allahu od prokletog šejtana.', en: 'I seek refuge in Allah from Satan the outcast.' },
        },
      ],
      src: 'Sahih al-Bukhari 3282, Sahih Muslim 2610',
      audio: { local: true, url: 'https://everyayah.com/data/Husary_128kbps/audhubillah.mp3' },
    },
    {
      id: 'thanks',
      scene: 'gift',
      c: '#b8475a',
      t: { bs: 'Kad mi neko učini dobro', en: 'Saying thank you' },
      lines: [
        {
          ar: 'جَزَاكَ اللَّهُ خَيْرًا',
          tr: { bs: 'Džezakellahu hajren.', en: 'Jazakallahu khayran.' },
          m: { bs: 'Allah te nagradio dobrim.', en: 'May Allah reward you with good.' },
        },
      ],
      src: "Jami' at-Tirmidhi 2035",
      audio: null, // no clean recording yet (Hisn al-Muslim no. 198)
    },
  ];

  const pad3 = (n) => String(n).padStart(3, '0');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /** The files to play, in order, and where in each (seconds; to 0 = to the end). */
  function partsOf(d, remote) {
    if (!remote && d.audio.local) return [{ url: `${MEDIA}${d.id}.mp3`, from: 0, to: 0, local: true }];
    if (d.audio.url) return [{ url: d.audio.url, from: 0, to: 0 }];
    return d.audio.quran.map(([s, a, from, to]) => ({ url: `${QURAN}${pad3(s)}${pad3(a)}.mp3`, from: from / 1000, to: to / 1000 }));
  }
  const T = {
    title: { bs: 'Dove', en: 'Duas' },
    sub: { bs: 'Dove za svaki dan', en: 'Duas for every day' },
    listen: { bs: 'Slušaj', en: 'Listen' },
    stop: { bs: 'Stani', en: 'Stop' },
    of: { bs: '{a}–{b} od {n}', en: '{a}–{b} of {n}' },
    none: { bs: 'Za ovu dovu još nema snimka', en: 'There is no recording of this dua yet' },
    husary: { bs: 'Uči hafiz Mahmud Halil el-Husari', en: 'Recited by Shaykh Mahmoud Khalil al-Husary' },
    muted: { bs: 'Zvuk je isključen (gore desno)', en: 'The sound is off (top right)' },
    failed: { bs: 'Učenje se sada ne može pustiti. Pokušaj malo kasnije.', en: "The recitation couldn't play just now. Try again in a little while." },
    offline: { bs: 'Za slušanje treba internet', en: 'Listening needs the internet' },
  };

  const ICON = {
    left: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>',
    right:
      '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 5.5L16 12l-6.5 6.5"/></svg>',
    hear: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18.3 6.3a8 8 0 0 1 0 11.4"/></svg>',
    stop: '<svg viewBox="0 0 24 24" width="26" height="26"><rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor"/></svg>',
  };

  // In the catalog, `#nn-catalog button { background: none; border: 0; ... }` outranks
  // any class rule, so the app's own rules are lifted above it (and match
  // just the same outside the catalog).
  const lift = (text) => text.replace(/^\.nd-/gm, ':is(#nn-catalog, .nd) .nd-');

  function css(F, A) {
    return lift(`
.nd { position: relative; width: 100%; height: 100%; overflow: hidden; background: ${C.bg}; color: ${C.cream};
  font: 400 20px/1.3 ${F}; user-select: none; -webkit-user-select: none; touch-action: none; -webkit-tap-highlight-color: transparent; }
.nd * { box-sizing: border-box; }
:where(.nd) button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; outline: none;
  -webkit-tap-highlight-color: transparent; }
.nd .ar { font-family: ${A}; direction: rtl; unicode-bidi: isolate; }
.nd [hidden] { display: none !important; }
.nd-view { position: absolute; inset: 0; }
.nd svg.sc { display: block; width: 100%; height: 100%; }

.nd-head { position: absolute; left: 0; right: 0; top: 0; height: 86px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; }
.nd-title { font-weight: 600; font-size: 30px; letter-spacing: -.01em; }
.nd-sub { font-size: 17px; color: rgba(251,243,226,.7); }
.nd-pill { position: absolute; top: 16px; height: 50px; padding: 0 8px; border-radius: 25px; display: inline-flex; align-items: center; gap: 4px;
  font-weight: 600; font-size: 18px; border: 2px solid rgba(251,243,226,.32); color: ${C.cream}; }
.nd-pill b { font-weight: 600; padding: 4px 9px; border-radius: 14px; opacity: .55; }
.nd-pill b.on { background: ${C.cream}; color: ${C.bg}; opacity: 1; }

.nd-grid { position: absolute; left: 96px; right: 96px; top: 92px; bottom: 54px; display: grid; grid-template-columns: repeat(4, 1fr);
  grid-template-rows: repeat(2, 1fr); gap: 16px; }
.nd-card { position: relative; border-radius: 18px; background: ${C.paper}; color: ${C.ink}; overflow: hidden; display: flex; flex-direction: column;
  box-shadow: 0 4px 0 #b9a77e; transition: transform .08s, box-shadow .08s; }
.nd-card:active { transform: translateY(3px); box-shadow: 0 1px 0 #b9a77e; }
.nd-card .pic { flex: none; aspect-ratio: 4 / 3; overflow: hidden; }
.nd-card .t { flex: 1; display: flex; align-items: center; justify-content: center; text-align: center; padding: 4px 10px; font-weight: 600; font-size: 18px;
  line-height: 1.15; color: var(--c); }
.nd-foot { position: absolute; left: 0; right: 0; bottom: 16px; text-align: center; font-size: 16px; color: rgba(251,243,226,.6); }

.nd-arrow { position: absolute; top: 262px; width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center;
  border: 2px solid rgba(251,243,226,.35); color: ${C.cream}; z-index: 2; }
.nd-arrow:active { background: rgba(251,243,226,.14); }
.nd-arrow.off { opacity: .22; pointer-events: none; }

.nd-pic { position: absolute; left: 96px; top: 96px; width: 300px; height: 225px; border-radius: 22px; overflow: hidden; }
.nd-listen { position: absolute; left: 96px; top: 346px; width: 300px; height: 76px; border-radius: 38px; display: flex; align-items: center;
  justify-content: center; gap: 12px; font-weight: 600; font-size: 24px; background: ${C.saffron}; color: ${C.saffronInk};
  box-shadow: 0 5px 0 ${C.saffronDeep}; transition: transform .08s, box-shadow .08s; }
.nd-listen:active { transform: translateY(3px); box-shadow: 0 2px 0 ${C.saffronDeep}; }
.nd-listen.on { background: ${C.cream}; box-shadow: 0 5px 0 #b9a77e; }
.nd-none { position: absolute; left: 96px; top: 346px; width: 300px; height: 76px; border-radius: 38px; display: flex; align-items: center;
  justify-content: center; text-align: center; padding: 0 22px; font-size: 18px; line-height: 1.2; color: rgba(251,243,226,.78);
  border: 2px dashed rgba(251,243,226,.3); }
.nd-credit { position: absolute; left: 96px; width: 300px; top: 440px; text-align: center; font-size: 14px; line-height: 1.35; color: rgba(251,243,226,.62); }
.nd-paper { position: absolute; left: 420px; right: 96px; top: 84px; bottom: 22px; border-radius: 24px; background: ${C.paper}; color: ${C.ink};
  overflow: hidden; padding: calc(22px * var(--k, 1)) 26px 0; display: flex; flex-direction: column; }
.nd-paper::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 9px; background: var(--c); }
.nd-paper .h { font-weight: 600; font-size: calc(26px * var(--k, 1)); color: var(--c); letter-spacing: -.01em; }
.nd-paper .ln { margin-top: calc(14px * var(--k, 1)); }
.nd-paper .n { font-size: calc(16px * var(--k, 1)); font-weight: 600; color: ${C.muted}; }
.nd-paper .a { font-size: calc(40px * var(--k, 1)); line-height: 1.7; text-align: right; margin-top: 2px; transition: color .2s; }
.nd-paper.on .a { color: ${C.teal}; }
.nd-paper .tr { font-size: calc(18px * var(--k, 1)); color: ${C.muted}; font-style: italic; margin-top: 2px; }
.nd-paper .m { font-size: calc(19px * var(--k, 1)); margin-top: 4px; }
.nd-paper .src { margin-top: auto; padding: 12px 0 16px; font-size: 14px; color: ${C.muted}; }

.nd-toast { position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); padding: 10px 22px; border-radius: 22px; background: ${C.ink};
  color: ${C.cream}; font-weight: 600; font-size: 19px; white-space: nowrap; pointer-events: none; z-index: 6; transition: opacity .3s; }
`);
  }

  // A sound must never stop a tap from doing its work: a failing sound is skipped.
  function safeSound(s) {
    const quiet = (fn) =>
      typeof fn === 'function'
        ? (...a) => {
            try {
              return fn(...a);
            } catch {
              return undefined;
            }
          }
        : fn;
    const ui = {};
    Object.keys(s.ui || {}).forEach((k) => {
      ui[k] = quiet(s.ui[k]);
    });
    return { ...s, tone: quiet(s.tone), noise: quiet(s.noise), chime: quiet(s.chime), arp: quiet(s.arp), ui };
  }

  NNApps.register({
    id: 'duas',
    mount(el, ctx) {
      const { palette, store } = ctx;
      const sound = safeSound(ctx.sound);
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
        if (!id) return;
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
      const scene = (name) => `<svg class="sc" viewBox="0 0 240 180" aria-hidden="true">${SCENES[name]}</svg>`;

      const root = make('div', 'nd', el);
      make('style', '', root).textContent = css(palette.font, palette.arabic);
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

      let lang = store.get('lang', 'bs') === 'en' ? 'en' : 'bs';
      const t = (k, v = {}) => T[k][lang].replace(/\{(\w+)\}/g, (m, x) => (x in v ? String(v[x]) : m));
      const creditOf = (d) => (d.audio ? t('husary') : '');
      const heard = (() => {
        const h = store.get('heard', null);
        return h && typeof h === 'object' ? h : {};
      })();

      // ------------------------------------------------- recitation --

      const players = new Map(); // url -> HTMLAudioElement, oldest first
      let clip = null; // { d, parts, k, audio, to, stall, started, fadeAt, gap }
      let raf = 0;
      let speaking = false;
      let view = 'list';
      const offSound = sound.onChange((m) => {
        players.forEach((a) => {
          a.muted = m;
        });
      });

      function drop(a) {
        a.pause();
        a.removeAttribute('src');
        a.load();
      }
      function playerFor(url) {
        let a = players.get(url);
        if (a) {
          players.delete(url);
          players.set(url, a);
          return a;
        }
        a = new Audio();
        a.preload = 'auto';
        a.src = url;
        on(a, 'playing', () => {
          if (!clip || clip.audio !== a) return;
          clip.started = true;
          cancel(clip.stall);
        });
        on(a, 'ended', () => {
          if (clip && clip.audio === a) partDone(clip);
        });
        on(a, 'error', () => {
          if (players.get(url) === a) players.delete(url);
          if (clip && clip.audio === a && !disposed) failed(clip);
        });
        players.set(url, a);
        while (players.size > KEEP_PLAYERS) {
          const [oldUrl, old] = players.entries().next().value;
          players.delete(oldUrl);
          if (!clip || clip.audio !== old) drop(old);
        }
        return a;
      }

      function setSpeaking(v) {
        if (speaking === v) return;
        speaking = v;
        ctx.setBusy(speaking);
        paintPlaying();
      }

      const noLocal = new Set(); // duas whose clip is not on this Pi
      function play(d, remote = noLocal.has(d.id)) {
        if (!d.audio) return;
        hush();
        const c = { d, parts: partsOf(d, remote), k: 0, audio: null, to: 0, stall: 0, started: false, fadeAt: 0, gap: 0 };
        clip = c;
        setSpeaking(true);
        startPart(c);
        heard[d.id] = (Number(heard[d.id]) || 0) + 1;
        store.set('heard', heard);
        if (sound.muted()) toast(t('muted'));
      }
      function startPart(c) {
        const p = c.parts[c.k];
        const audio = playerFor(p.url);
        c.audio = audio;
        c.to = p.to;
        c.started = false;
        c.fadeAt = 0;
        audio.muted = sound.muted();
        audio.volume = 1;
        audio.currentTime = p.from;
        cancel(c.stall);
        c.stall = later(() => {
          if (clip === c && c.audio === audio && !c.started) {
            if (players.get(p.url) === audio) players.delete(p.url);
            failed(c);
            drop(audio);
          }
        }, p.local ? LOCAL_STALL_MS : STALL_MS);
        const pr = audio.play();
        if (pr && pr.catch) {
          pr.catch((err) => {
            if (clip === c && c.audio === audio && !(err && err.name === 'AbortError')) failed(c);
          });
        }
        if (c.to && !raf) raf = requestAnimationFrame(tick);
      }
      function partDone(c) {
        if (clip !== c) return;
        cancel(c.stall);
        if (!c.audio.paused) c.audio.pause();
        c.audio.volume = 1;
        if (c.k + 1 < c.parts.length) {
          c.k++;
          c.gap = later(() => {
            if (clip === c) startPart(c);
          }, 250);
          return;
        }
        hush();
      }
      /** Stops the recitation without telling anyone. */
      function hush() {
        const c = clip;
        clip = null;
        if (c) {
          cancel(c.stall);
          cancel(c.gap);
          if (c.audio) {
            if (!c.audio.paused) c.audio.pause();
            c.audio.volume = 1;
          }
        }
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        setSpeaking(false);
      }
      function failed(c) {
        if (clip !== c) return;
        const p = c.parts[c.k];
        if (p && p.local && !c.started) {
          // the clip is not on this Pi: the same words from the internet
          noLocal.add(c.d.id);
          if (players.get(p.url) === c.audio) players.delete(p.url);
          drop(c.audio);
          play(c.d, true);
          return;
        }
        hush();
        toast(navigator.onLine ? t('failed') : t('offline'));
      }
      // Ends a cut part at its last word, with a short fade.
      function tick(now) {
        raf = 0;
        const c = clip;
        if (!c || disposed || !c.to) return;
        if (c.started && !c.fadeAt && c.audio.currentTime >= c.to - 0.06) c.fadeAt = now;
        if (c.fadeAt) {
          const k = (now - c.fadeAt) / 120;
          c.audio.volume = clamp(1 - k, 0, 1);
          if (k >= 1) {
            partDone(c);
            return;
          }
        }
        raf = requestAnimationFrame(tick);
      }
      on(document, 'visibilitychange', () => {
        if (document.hidden) hush();
      });

      let toastNode = null;
      let toastTimer = 0;
      function toast(text) {
        if (!toastNode) toastNode = make('div', 'nd-toast', root);
        toastNode.textContent = text;
        toastNode.style.opacity = '1';
        cancel(toastTimer);
        toastTimer = later(() => {
          toastNode.style.opacity = '0';
        }, 3000);
      }

      // ---------------------------------------------------- the list --

      const listView = make('div', 'nd-view', root);
      const head = make('div', 'nd-head', listView);
      const title = make('div', 'nd-title', head);
      const sub = make('div', 'nd-sub', head);
      const langBtn = button('nd-pill', listView, '', () => {
        sound.ui.tap();
        lang = lang === 'bs' ? 'en' : 'bs';
        store.set('lang', lang);
        renderList();
      });
      langBtn.style.right = '150px';
      const grid = make('div', 'nd-grid', listView);
      const foot = make('div', 'nd-foot', listView);
      const pagePrev = button('nd-arrow', listView, ICON.left, () => turnPage(-1));
      pagePrev.style.left = '18px';
      const pageNext = button('nd-arrow', listView, ICON.right, () => turnPage(1));
      pageNext.style.right = '18px';

      const PAGES = Math.ceil(DUAS.length / PER_PAGE);
      let page = clamp(Number(store.get('page', 0)) || 0, 0, PAGES - 1);

      const cards = DUAS.map((d, i) => {
        const card = button('nd-card', grid, '', () => openDua(i));
        card.style.setProperty('--c', d.c);
        card.hidden = true;
        const pic = make('div', 'pic', card);
        const name = make('div', 't', card);
        return { card, pic, name };
      });
      let cardsLang = '';
      function renderList() {
        langBtn.innerHTML = `<b class="${lang === 'bs' ? 'on' : ''}">Bosanski</b><b class="${lang === 'en' ? 'on' : ''}">English</b>`;
        title.textContent = t('title');
        sub.textContent = t('sub');
        const first = page * PER_PAGE;
        cards.forEach((c, i) => {
          const here = i >= first && i < first + PER_PAGE;
          c.card.hidden = !here;
          // pictures are drawn the first time their page is shown, then kept
          if (here && !c.pic.firstChild) c.pic.innerHTML = scene(DUAS[i].scene);
        });
        if (cardsLang !== lang) {
          cardsLang = lang;
          cards.forEach((c, i) => {
            c.name.textContent = DUAS[i].t[lang];
          });
        }
        foot.textContent = t('of', { a: first + 1, b: Math.min(DUAS.length, first + PER_PAGE), n: DUAS.length });
        pagePrev.classList.toggle('off', page <= 0);
        pageNext.classList.toggle('off', page >= PAGES - 1);
      }
      function turnPage(dir) {
        const to = clamp(page + dir, 0, PAGES - 1);
        if (to === page) return;
        sound.ui.tap();
        page = to;
        store.set('page', page);
        renderList();
      }

      // ------------------------------------------------------ a dua --

      const duaView = make('div', 'nd-view', root);
      const pic = make('div', 'nd-pic', duaView);
      const listenBtn = button('nd-listen', duaView, '', () => {
        if (clip && clip.d === DUAS[cur]) {
          sound.ui.tap();
          hush();
        } else play(DUAS[cur]);
      });
      const credit = make('div', 'nd-credit', duaView);
      const none = make('div', 'nd-none', duaView);
      const paper = make('div', 'nd-paper', duaView);
      const prevBtn = button('nd-arrow', duaView, ICON.left, () => turnDua(-1));
      prevBtn.style.left = '18px';
      const nextBtn = button('nd-arrow', duaView, ICON.right, () => turnDua(1));
      nextBtn.style.right = '18px';
      let cur = 0;
      const fits = new Map(); // dua-lang -> type scale that fits

      function paintPlaying() {
        const has = !!DUAS[cur].audio;
        listenBtn.hidden = !has;
        none.hidden = has;
        none.textContent = t('none');
        const playing = !!clip && clip.d === DUAS[cur] && view === 'dua';
        paper.classList.toggle('on', playing);
        listenBtn.classList.toggle('on', playing);
        listenBtn.innerHTML = playing ? `${ICON.stop}<span>${t('stop')}</span>` : `${ICON.hear}<span>${t('listen')}</span>`;
      }

      function paintDua() {
        const d = DUAS[cur];
        pic.innerHTML = scene(d.scene);
        credit.textContent = creditOf(d);
        paper.style.setProperty('--c', d.c);
        paper.innerHTML = '';
        make('div', 'h', paper, d.t[lang]);
        d.lines.forEach((l) => {
          const box = make('div', 'ln', paper);
          if (l.note) make('div', 'n', box, l.note[lang]);
          const a = make('div', 'a ar', box, l.ar);
          a.lang = 'ar';
          make('div', 'tr', box, l.tr[lang]);
          make('div', 'm', box, l.m[lang]);
        });
        make('div', 'src', paper, d.src);
        // Long duas get smaller type until they fit the page (worked out once).
        const key = `${d.id}-${lang}`;
        let k = fits.get(key);
        if (k === undefined) {
          k = 1;
          paper.style.setProperty('--k', '1');
          const need = paper.scrollHeight;
          const room = paper.clientHeight;
          if (need > room + 1) {
            // the largest scale that fits, found in a few steps (lines rewrap as type shrinks)
            let lo = 0.55;
            let hi = 1;
            for (let i = 0; i < 5; i++) {
              const mid = (lo + hi) / 2;
              paper.style.setProperty('--k', mid.toFixed(3));
              if (paper.scrollHeight > paper.clientHeight + 1) hi = mid;
              else lo = mid;
            }
            k = Math.floor(lo * 100) / 100;
            paper.style.setProperty('--k', k.toFixed(2));
          }
          fits.set(key, k);
        } else paper.style.setProperty('--k', String(k));
        prevBtn.classList.toggle('off', cur <= 0);
        nextBtn.classList.toggle('off', cur >= DUAS.length - 1);
        paintPlaying();
      }

      function turnDua(dir) {
        const to = clamp(cur + dir, 0, DUAS.length - 1);
        if (to === cur) return;
        sound.ui.tap();
        hush();
        cur = to;
        store.set('last', DUAS[cur].id);
        paintDua();
      }

      // ------------------------------------------------ navigation --

      function show(v) {
        hush();
        view = v;
        listView.hidden = v !== 'list';
        duaView.hidden = v !== 'dua';
      }
      function openList() {
        show('list');
        renderList();
      }
      function openDua(i) {
        sound.ui.tap();
        cur = i;
        store.set('last', DUAS[cur].id);
        show('dua');
        paintDua();
      }

      ctx.onBack(() => {
        if (view === 'list') return false;
        sound.ui.tap();
        page = Math.floor(cur / PER_PAGE);
        store.set('page', page);
        openList();
        return true;
      });

      openList();

      return () => {
        disposed = true;
        ac.abort();
        timers.forEach((id) => clearTimeout(id));
        timers.clear();
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        clip = null;
        players.forEach(drop);
        players.clear();
        offSound();
        root.remove();
        ctx.setBusy(false);
      };
    },
  });
})();

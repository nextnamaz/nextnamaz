/*
 * Night sky: the real sky over the family's home in Stockholm, right now.
 * About two hundred named and unnamed bright stars sit where they really
 * are, turning slowly with the clock, with the Milky Way across them on dark
 * nights and a few hundred faint stars behind. The sun and the moon (with its
 * real phase) are where they really are too. A hill with pines and a small
 * house with a lit window stands in front; the house's light can be switched.
 *
 * Drag the hills (or the empty sky) to turn around: north, east, south, west.
 * Tap a star for its name, most of them Arabic in origin, and what the name
 * means. Draw with a finger from star to star along a constellation to find
 * it; found ones keep their lines and names and are remembered. Shooting stars
 * come now and then (more on real meteor-shower nights); tap one quickly to
 * catch it, and the catch is counted. A satellite drifts over sometimes. The
 * Qibla is marked on the horizon. By day a note says when the stars come out,
 * and you can peek at tonight's sky.
 *
 * Light work per frame: the sky, the stars, the Milky Way and the land are
 * painted into one canvas and repainted only every twenty seconds, when the
 * view turns, or when something found changes. Each frame blits it and draws
 * a few small moving things. Flat colours, crisp edges, no glow.
 */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const RAD = Math.PI / 180;
  const MIN = 60e3;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;
  const LAT = 59.33; // the family's sky: Stockholm
  const LON = 18.07;
  const MAKKAH = [21.4225, 39.8262];
  const FRAME_MS = 1000 / 30 - 3; // never more than 30 fps
  const CALM_MS = 1000 / 20 - 3; // 20 fps when nothing moves
  const BW = 1024;
  const BH = 600;
  const CX = 512; // the view's centre, on the horizon
  const HOR = 470; // where the horizon is
  const K = 290; // pixels per unit of the stereographic view
  const REPAINT_S = 20;

  const SIN_LAT = Math.sin(LAT * RAD);
  const COS_LAT = Math.cos(LAT * RAD);

  // ------------------------------------------------------------ the stars --
  // [constellation, RA hours, Dec degrees, magnitude, colour, id, name]
  // Colours: b blue-white, w white, y yellow-white, o orange, r red.
  const CAT = [
    ['UMa', 11.062, 61.75, 1.8, 'o', 'dubhe', 'Dubhe'],
    ['UMa', 11.031, 56.38, 2.35, 'w', 'merak', 'Merak'],
    ['UMa', 11.897, 53.69, 2.4, 'w', 'phecda', 'Phecda'],
    ['UMa', 12.257, 57.03, 3.3, 'w', 'megrez', 'Megrez'],
    ['UMa', 12.9, 55.96, 1.75, 'w', 'alioth', 'Alioth'],
    ['UMa', 13.399, 54.93, 2.2, 'w', 'mizar', 'Mizar'],
    ['UMa', 13.42, 54.99, 4.0, 'w', 'alcor', 'Alkor'],
    ['UMa', 13.792, 49.31, 1.85, 'b', 'alkaid', 'Alkaid'],
    ['UMa', 8.505, 60.72, 3.35, 'y', 'omuma', ''],
    ['UMa', 8.987, 48.04, 3.1, 'w', 'talitha', 'Talitha'],
    ['UMa', 9.06, 47.16, 3.6, 'w', 'kauma', ''],
    ['UMa', 9.548, 51.68, 3.2, 'w', 'thuma', ''],
    ['UMa', 9.525, 63.06, 3.65, 'y', 'huma', ''],
    ['UMa', 9.85, 59.04, 3.8, 'y', 'upuma', ''],
    ['UMa', 10.285, 42.91, 3.45, 'w', 'taniab', 'Tania Borealis'],
    ['UMa', 10.372, 41.5, 3.05, 'o', 'taniaa', 'Tania Australis'],
    ['UMa', 11.161, 44.5, 3.0, 'o', 'psuma', ''],
    ['UMa', 11.768, 47.78, 3.7, 'o', 'chuma', ''],
    ['UMa', 11.308, 33.09, 3.5, 'o', 'alulab', 'Alula Borealis'],
    ['UMa', 11.304, 31.53, 3.8, 'y', 'alulaa', ''],
    ['UMi', 2.53, 89.26, 2.0, 'y', 'polaris', 'Sjevernjača'],
    ['UMi', 17.537, 86.59, 4.35, 'w', 'deumi', ''],
    ['UMi', 16.766, 82.04, 4.2, 'y', 'epumi', ''],
    ['UMi', 15.734, 77.79, 4.3, 'w', 'zeumi', ''],
    ['UMi', 14.845, 74.16, 2.1, 'o', 'kochab', 'Kochab'],
    ['UMi', 15.345, 71.83, 3.0, 'w', 'pherkad', 'Pherkad'],
    ['UMi', 16.292, 75.76, 4.95, 'w', 'etumi', ''],
    ['Cas', 0.153, 59.15, 2.3, 'y', 'caph', 'Caph'],
    ['Cas', 0.675, 56.54, 2.25, 'o', 'schedar', 'Schedar'],
    ['Cas', 0.945, 60.72, 2.4, 'b', 'gacas', ''],
    ['Cas', 1.43, 60.24, 2.7, 'w', 'ruchbah', 'Ruchbah'],
    ['Cas', 1.907, 63.67, 3.35, 'b', 'segin', ''],
    ['Cep', 21.31, 62.59, 2.45, 'w', 'alderamin', 'Alderamin'],
    ['Cep', 21.478, 70.56, 3.2, 'b', 'alfirk', 'Alfirk'],
    ['Cep', 23.656, 77.63, 3.2, 'o', 'errai', 'Errai'],
    ['Cep', 22.181, 58.2, 3.35, 'o', 'zecep', ''],
    ['Cep', 22.828, 66.2, 3.5, 'o', 'iocep', ''],
    ['Dra', 17.943, 51.49, 2.25, 'o', 'eltanin', 'Eltanin'],
    ['Dra', 17.507, 52.3, 2.8, 'y', 'rastaban', 'Rastaban'],
    ['Dra', 17.892, 56.87, 3.75, 'o', 'xidra', ''],
    ['Dra', 17.537, 55.18, 4.9, 'w', 'nudra', ''],
    ['Dra', 19.209, 67.66, 3.05, 'y', 'altais', 'Altais'],
    ['Dra', 19.803, 70.27, 3.8, 'y', 'epdra', ''],
    ['Dra', 17.146, 65.71, 3.2, 'b', 'zedra', ''],
    ['Dra', 16.4, 61.51, 2.7, 'y', 'etdra', ''],
    ['Dra', 15.415, 58.97, 3.3, 'o', 'iodra', ''],
    ['Dra', 14.073, 64.38, 3.65, 'w', 'thuban', 'Thuban'],
    ['Dra', 12.558, 69.79, 3.85, 'b', 'kadra', ''],
    ['Dra', 11.524, 69.33, 3.85, 'r', 'ladra', ''],
    ['Boo', 14.261, 19.18, -0.05, 'o', 'arcturus', 'Arktur'],
    ['Boo', 14.75, 27.07, 2.4, 'o', 'izar', 'Izar'],
    ['Boo', 13.911, 18.4, 2.7, 'y', 'muphrid', 'Muphrid'],
    ['Boo', 14.535, 38.31, 3.0, 'w', 'gaboo', ''],
    ['Boo', 15.032, 40.39, 3.5, 'y', 'nekkar', 'Nekkar'],
    ['Boo', 15.258, 33.31, 3.5, 'y', 'deboo', ''],
    ['Boo', 14.53, 30.37, 3.6, 'o', 'rhboo', ''],
    ['CrB', 15.578, 26.71, 2.2, 'w', 'alphecca', 'Alphecca'],
    ['CrB', 15.464, 29.11, 3.7, 'w', 'becrb', ''],
    ['CrB', 15.712, 26.3, 3.8, 'w', 'gacrb', ''],
    ['CrB', 15.827, 26.07, 4.6, 'y', 'decrb', ''],
    ['CrB', 15.549, 31.36, 4.1, 'b', 'thcrb', ''],
    ['CrB', 15.96, 26.88, 4.15, 'o', 'epcrb', ''],
    ['Her', 17.244, 14.39, 3.1, 'r', 'rasalgethi', 'Rasalgethi'],
    ['Her', 16.504, 21.49, 2.8, 'y', 'beher', ''],
    ['Her', 16.688, 31.6, 2.8, 'y', 'zeher', ''],
    ['Her', 17.251, 36.81, 3.15, 'o', 'piher', ''],
    ['Her', 16.715, 38.92, 3.5, 'y', 'ether', ''],
    ['Her', 17.005, 30.93, 3.9, 'w', 'epher', ''],
    ['Her', 17.251, 24.84, 3.1, 'w', 'deher', ''],
    ['Lyr', 18.616, 38.78, 0.03, 'b', 'vega', 'Vega'],
    ['Lyr', 18.835, 33.36, 3.5, 'b', 'sheliak', 'Sheliak'],
    ['Lyr', 18.982, 32.69, 3.25, 'b', 'sulafat', 'Sulafat'],
    ['Lyr', 18.746, 37.61, 4.35, 'w', 'zelyr', ''],
    ['Lyr', 18.908, 36.9, 4.3, 'r', 'delyr', ''],
    ['Lyr', 18.739, 39.67, 4.6, 'w', 'eplyr', ''],
    ['Cyg', 20.69, 45.28, 1.25, 'w', 'deneb', 'Deneb'],
    ['Cyg', 20.37, 40.26, 2.2, 'y', 'sadr', 'Sadr'],
    ['Cyg', 20.77, 33.97, 2.5, 'o', 'gienah', 'Gienah'],
    ['Cyg', 19.75, 45.13, 2.9, 'b', 'decyg', ''],
    ['Cyg', 19.512, 27.96, 3.05, 'o', 'albireo', 'Albireo'],
    ['Cyg', 19.938, 35.08, 3.9, 'o', 'etcyg', ''],
    ['Cyg', 21.216, 30.23, 3.2, 'y', 'zecyg', ''],
    ['Cyg', 19.285, 53.37, 3.8, 'y', 'kacyg', ''],
    ['Aql', 19.846, 8.87, 0.77, 'w', 'altair', 'Altair'],
    ['Aql', 19.771, 10.61, 2.7, 'o', 'gaaql', ''],
    ['Aql', 19.922, 6.41, 3.7, 'y', 'beaql', ''],
    ['Aql', 19.425, 3.11, 3.35, 'w', 'deaql', ''],
    ['Aql', 19.09, 13.86, 3.0, 'w', 'zeaql', ''],
    ['Aql', 19.104, -4.88, 3.4, 'b', 'laaql', ''],
    ['Aql', 20.188, -0.82, 3.2, 'w', 'thaql', ''],
    ['Oph', 17.582, 12.56, 2.1, 'w', 'rasalhague', 'Rasalhague'],
    ['Oph', 17.724, 4.57, 2.75, 'o', 'cebalrai', 'Cebalrai'],
    ['Oph', 17.173, -15.72, 2.4, 'w', 'sabik', 'Sabik'],
    ['Oph', 16.619, -10.57, 2.55, 'b', 'zeoph', ''],
    ['Oph', 16.239, -3.69, 2.75, 'r', 'yedprior', 'Yed Prior'],
    ['Oph', 16.305, -4.69, 3.2, 'y', 'epoph', ''],
    ['Ser', 15.738, 6.43, 2.6, 'o', 'unukalhai', 'Unukalhai'],
    ['Sco', 16.49, -26.43, 1.0, 'r', 'antares', 'Antares'],
    ['Sco', 16.006, -22.62, 2.3, 'b', 'dschubba', 'Dschubba'],
    ['Sco', 16.091, -19.81, 2.6, 'b', 'besco', ''],
    ['Lib', 14.848, -16.04, 2.75, 'w', 'zubenelgenubi', 'Zubenelgenubi'],
    ['Lib', 15.283, -9.38, 2.6, 'b', 'zubeneschamali', 'Zubeneschamali'],
    ['Vir', 13.42, -11.16, 0.97, 'b', 'spica', 'Spika'],
    ['Vir', 12.694, -1.45, 2.7, 'w', 'gavir', ''],
    ['Vir', 13.036, 10.96, 2.85, 'y', 'epvir', ''],
    ['Vir', 12.927, -3.4, 3.4, 'r', 'devir', ''],
    ['Vir', 11.845, 1.76, 3.6, 'y', 'zavijava', 'Zavijava'],
    ['Vir', 13.578, -0.6, 3.4, 'w', 'zevir', ''],
    ['Crv', 12.498, -16.52, 2.95, 'w', 'algorab', 'Algorab'],
    ['Crv', 12.263, -17.54, 2.6, 'b', 'gacrv', ''],
    ['Crv', 12.573, -23.4, 2.65, 'y', 'becrv', ''],
    ['CVn', 12.934, 38.32, 2.9, 'w', 'corcaroli', ''],
    ['Leo', 10.14, 11.97, 1.35, 'b', 'regulus', 'Regul'],
    ['Leo', 10.122, 16.76, 3.5, 'w', 'etleo', ''],
    ['Leo', 10.333, 19.84, 2.0, 'o', 'algieba', 'Algieba'],
    ['Leo', 10.278, 23.42, 3.4, 'w', 'adhafera', 'Adhafera'],
    ['Leo', 9.879, 26.01, 3.9, 'o', 'rasalas', 'Rasalas'],
    ['Leo', 9.764, 23.77, 3.0, 'y', 'epleo', ''],
    ['Leo', 11.235, 20.52, 2.55, 'w', 'zosma', ''],
    ['Leo', 11.237, 15.43, 3.3, 'w', 'chertan', 'Chertan'],
    ['Leo', 11.818, 14.57, 2.1, 'w', 'denebola', 'Denebola'],
    ['Hya', 9.46, -8.66, 2.0, 'o', 'alphard', 'Alphard'],
    ['Gem', 7.577, 31.89, 1.6, 'w', 'castor', 'Kastor'],
    ['Gem', 7.755, 28.03, 1.15, 'o', 'pollux', 'Poluks'],
    ['Gem', 6.629, 16.4, 1.9, 'w', 'alhena', 'Alhena'],
    ['Gem', 6.732, 25.13, 3.0, 'y', 'mebsuta', 'Mebsuta'],
    ['Gem', 6.383, 22.51, 2.9, 'r', 'mugem', ''],
    ['Gem', 6.248, 22.51, 3.3, 'r', 'etgem', ''],
    ['Gem', 7.335, 21.98, 3.5, 'w', 'wasat', 'Wasat'],
    ['Gem', 7.741, 24.4, 3.6, 'y', 'kagem', ''],
    ['Gem', 6.755, 12.9, 3.35, 'w', 'xigem', ''],
    ['CMi', 7.655, 5.22, 0.37, 'w', 'procyon', 'Prokion'],
    ['CMi', 7.453, 8.29, 2.9, 'b', 'gomeisa', 'Gomeisa'],
    ['CMa', 6.752, -16.72, -1.46, 'w', 'sirius', 'Sirijus'],
    ['CMa', 6.378, -17.96, 1.98, 'b', 'mirzam', 'Mirzam'],
    ['Ori', 5.919, 7.41, 0.5, 'r', 'betelgeuse', 'Betelgez'],
    ['Ori', 5.242, -8.2, 0.13, 'b', 'rigel', 'Rigel'],
    ['Ori', 5.419, 6.35, 1.64, 'b', 'bellatrix', 'Bellatrix'],
    ['Ori', 5.533, -0.3, 2.25, 'b', 'mintaka', 'Mintaka'],
    ['Ori', 5.604, -1.2, 1.7, 'b', 'alnilam', 'Alnilam'],
    ['Ori', 5.679, -1.94, 1.8, 'b', 'alnitak', 'Alnitak'],
    ['Ori', 5.796, -9.67, 2.1, 'b', 'saiph', 'Saiph'],
    ['Ori', 5.585, 9.93, 3.4, 'b', 'meissa', 'Meissa'],
    ['Ori', 4.83, 6.96, 3.2, 'w', 'piori', ''],
    ['Ori', 5.408, -2.4, 3.35, 'b', 'etori', ''],
    ['Ori', 5.588, -5.39, 4.0, 'b', 'nebula', 'Orionova maglica'],
    ['Lep', 5.546, -17.82, 2.6, 'y', 'arneb', 'Arneb'],
    ['Lep', 5.471, -20.76, 2.8, 'y', 'nihal', 'Nihal'],
    ['Eri', 5.131, -5.09, 2.8, 'w', 'cursa', 'Cursa'],
    ['Tau', 4.599, 16.51, 0.85, 'o', 'aldebaran', 'Aldebaran'],
    ['Tau', 5.438, 28.61, 1.65, 'b', 'elnath', 'Elnath'],
    ['Tau', 5.627, 21.14, 3.0, 'b', 'zetau', ''],
    ['Tau', 4.33, 15.63, 3.65, 'o', 'gatau', ''],
    ['Tau', 4.382, 17.54, 3.75, 'o', 'detau', ''],
    ['Tau', 4.477, 19.18, 3.5, 'o', 'ain', 'Ain'],
    ['Tau', 4.479, 15.87, 3.4, 'w', 'thtau', ''],
    ['Tau', 4.011, 12.49, 3.4, 'b', 'latau', ''],
    ['Tau', 3.791, 24.11, 2.85, 'b', 'pleiades', 'Vlašići'],
    ['Tau', 3.819, 24.05, 3.6, 'b', 'atlas', ''],
    ['Tau', 3.749, 24.11, 3.7, 'b', 'electra', ''],
    ['Tau', 3.764, 24.37, 3.9, 'b', 'maia', ''],
    ['Tau', 3.772, 23.95, 4.2, 'b', 'merope', ''],
    ['Tau', 3.753, 24.47, 4.3, 'b', 'taygeta', ''],
    ['Aur', 5.278, 46.0, 0.08, 'y', 'capella', 'Kapela'],
    ['Aur', 5.992, 44.95, 1.9, 'w', 'menkalinan', 'Menkalinan'],
    ['Aur', 5.995, 37.21, 2.6, 'w', 'thaur', ''],
    ['Aur', 4.95, 33.17, 2.7, 'o', 'ioaur', ''],
    ['Aur', 5.033, 43.82, 3.0, 'y', 'epaur', ''],
    ['Aur', 5.109, 41.23, 3.2, 'b', 'etaur', ''],
    ['Aur', 5.042, 41.08, 3.75, 'o', 'zeaur', ''],
    ['Per', 3.405, 49.86, 1.8, 'y', 'mirfak', 'Mirfak'],
    ['Per', 3.136, 40.96, 2.1, 'b', 'algol', ''],
    ['Per', 3.08, 53.51, 2.9, 'y', 'gaper', ''],
    ['Per', 3.715, 47.79, 3.0, 'b', 'deper', ''],
    ['Per', 3.964, 40.01, 2.9, 'b', 'epper', ''],
    ['Per', 3.902, 31.88, 2.85, 'b', 'zeper', ''],
    ['And', 0.14, 29.09, 2.05, 'b', 'alpheratz', 'Alpheratz'],
    ['And', 0.655, 30.86, 3.3, 'o', 'deand', ''],
    ['And', 1.162, 35.62, 2.05, 'r', 'mirach', 'Mirach'],
    ['And', 2.065, 42.33, 2.1, 'o', 'almach', 'Almach'],
    ['Tri', 2.159, 34.99, 3.0, 'w', 'betri', ''],
    ['Tri', 1.885, 29.58, 3.4, 'y', 'altri', ''],
    ['Ari', 2.12, 23.46, 2.0, 'o', 'hamal', 'Hamal'],
    ['Ari', 1.911, 20.81, 2.65, 'w', 'sheratan', 'Sheratan'],
    ['Ari', 1.892, 19.29, 3.9, 'w', 'gaari', ''],
    ['Peg', 23.079, 15.21, 2.5, 'b', 'markab', 'Markab'],
    ['Peg', 23.063, 28.08, 2.45, 'r', 'scheat', 'Scheat'],
    ['Peg', 0.221, 15.18, 2.85, 'b', 'algenib', 'Algenib'],
    ['Peg', 21.736, 9.88, 2.4, 'o', 'enif', 'Enif'],
    ['Peg', 22.717, 30.22, 2.95, 'y', 'matar', 'Matar'],
    ['Peg', 22.691, 10.83, 3.4, 'b', 'zepeg', ''],
    ['Peg', 22.17, 6.2, 3.5, 'w', 'thpeg', ''],
    ['Cet', 3.038, 4.09, 2.5, 'r', 'menkar', 'Menkar'],
    ['Cet', 0.726, -17.99, 2.0, 'o', 'diphda', 'Diphda'],
    ['Cet', 2.722, 3.24, 3.5, 'w', 'gacet', ''],
    ['Aqr', 22.096, -0.32, 2.95, 'y', 'sadalmelik', 'Sadalmelik'],
    ['Aqr', 21.526, -5.57, 2.9, 'y', 'sadalsuud', 'Sadalsuud'],
    ['Cap', 21.784, -16.13, 2.85, 'w', 'denebalgedi', 'Deneb Algedi'],
    ['Cap', 20.35, -14.78, 3.05, 'y', 'becap', ''],
  ];

  // what the names mean: [Arabic, meaning, a line more]
  const NAMES = {
    Dubhe: ['dubb', 'medvjed', ''],
    Merak: ['al-maraqq', 'medvjeđi bok', 'Zajedno s Dubhe pokazuje put do Sjevernjače.'],
    Phecda: ['fakhidh', 'butina', ''],
    Megrez: ['al-maghriz', 'korijen repa', ''],
    Alioth: ['alyat', 'debeli rep', 'Najsjajnija zvijezda Velikih kola.'],
    Mizar: ["mi'zar", 'pojas', 'Pogledaj dobro: tik do nje je slabašni Alkor.'],
    Alkor: ['al-suhā', 'zaboravljena', 'Na njoj su ljudi nekad provjeravali vid.'],
    Alkaid: ["al-qā'id", 'vođa', 'Zadnja zvijezda na rudi.'],
    Talitha: ['al-qafza al-thālitha', 'treći skok', 'Tri para zvijezda ovdje su skokovi gazele.'],
    'Tania Borealis': ['al-qafza al-thāniya', 'drugi skok', 'Jedan od skokova gazele.'],
    'Tania Australis': ['al-qafza al-thāniya', 'drugi skok', 'Jedan od skokova gazele.'],
    'Alula Borealis': ['al-qafza al-ūlā', 'prvi skok', 'Jedan od skokova gazele.'],
    Sjevernjača: ['al-jadī', 'jare', 'Cijelo nebo se okreće oko nje.'],
    Kochab: ['al-kawkab', 'zvijezda', ''],
    Pherkad: ['al-farqad', 'tele', ''],
    Caph: ['al-kaff al-khaḍīb', 'ruka obojena kanom', ''],
    Schedar: ['al-ṣadr', 'grudi', ''],
    Ruchbah: ['al-rukba', 'koljeno', ''],
    Alderamin: ["al-dhirā' al-yamīn", 'desna ruka', ''],
    Alfirk: ['al-firq', 'stado', ''],
    Errai: ["al-rā'ī", 'pastir', 'Za dvije hiljade godina ona će biti Sjevernjača.'],
    Eltanin: ['al-tinnīn', 'zmaj', ''],
    Rastaban: ["ra's al-thu'bān", 'zmijina glava', ''],
    Altais: ['al-tays', 'jarac', ''],
    Thuban: ["al-thu'bān", 'zmija', 'Bila je Sjevernjača dok su se gradile piramide.'],
    Arktur: ['al-simāk al-rāmiḥ', 'onaj s kopljem', 'Najsjajnija zvijezda sjevernog neba.'],
    Izar: ['al-izār', 'ogrtač', ''],
    Muphrid: ['al-mufrid', 'onaj koji stoji sam', ''],
    Nekkar: ['al-baqqār', 'govedar', ''],
    Alphecca: ['nayyir al-fakka', 'sjajna u slomljenom prstenu', 'Dragulj u maloj kruni od zvijezda.'],
    Rasalgethi: ["ra's al-jāthī", 'glava onoga koji kleči', ''],
    Vega: ["al-nasr al-wāqi'", 'orao koji se obrušava', 'Jedna od tri zvijezde Ljetnog trougla.'],
    Sheliak: ['al-shilyāq', 'harfa', ''],
    Sulafat: ['al-sulaḥfāt', 'kornjača', ''],
    Deneb: ['dhanab al-dajāja', 'kokošiji rep', 'Jako je daleko, a ipak je vidimo ovako sjajnu.'],
    Sadr: ['ṣadr al-dajāja', 'kokošije grudi', ''],
    Gienah: ['al-janāḥ', 'krilo', ''],
    Albireo: ['', '', 'Kroz teleskop su to dvije zvijezde: zlatna i plava.'],
    Altair: ["al-nasr al-ṭā'ir", 'orao u letu', 'Jedna od tri zvijezde Ljetnog trougla.'],
    Rasalhague: ["ra's al-ḥawwā'", 'glava krotitelja zmija', ''],
    Cebalrai: ["kalb al-rā'ī", 'pastirov pas', ''],
    Sabik: ['al-sābiq', 'onaj koji ide naprijed', ''],
    'Yed Prior': ['yad', 'ruka', ''],
    Unukalhai: ["'unuq al-ḥayya", 'zmijin vrat', ''],
    Antares: ["qalb al-'aqrab", 'srce škorpije', 'Ogromna crvena zvijezda, ljeti nisko na jugu.'],
    Dschubba: ['al-jabha', 'čelo', ''],
    Zubenelgenubi: ['al-zubānā al-janūbiyya', 'južna klješta', ''],
    Zubeneschamali: ['al-zubānā al-shamāliyya', 'sjeverna klješta', ''],
    Spika: ["al-simāk al-a'zal", 'nenaoružani', ''],
    Zavijava: ["zāwiyat al-'awwā'", 'ugao onoga koji laje', ''],
    Algorab: ['al-ghurāb', 'gavran', ''],
    Regul: ['qalb al-asad', 'lavlje srce', ''],
    Algieba: ['al-jabha', 'lavlje čelo', ''],
    Adhafera: ['al-ḍafīra', 'uvojak grive', ''],
    Rasalas: ["ra's al-asad", 'lavlja glava', ''],
    Chertan: ['al-kharātān', 'dva mala rebra', ''],
    Denebola: ['dhanab al-asad', 'lavlji rep', ''],
    Alphard: ['al-fard', 'usamljena', 'Blizu nje nema nijedne sjajne zvijezde.'],
    Kastor: ["al-taw'amān", 'blizanci', 'S Poluksom čini dvije glave Blizanaca.'],
    Poluks: ["al-taw'amān", 'blizanci', 'S Kastorom čini dvije glave Blizanaca.'],
    Alhena: ["al-han'a", 'znak na devinom vratu', ''],
    Mebsuta: ['al-mabsūṭa', 'ispružena šapa', ''],
    Wasat: ['wasaṭ', 'sredina', ''],
    Prokion: ["al-shi'rā al-shāmiyya", 'sjeverni Sirijus', ''],
    Gomeisa: ["al-ghumaiṣā'", 'ona sanjivih očiju', ''],
    Sirijus: ["al-shi'rā", '', "Najsjajnija zvijezda noći, spomenuta u Kur'anu (En-Nedžm, 53:49)."],
    Mirzam: ['al-murzim', 'glasnik', 'Izlazi malo prije Sirijusa.'],
    Betelgez: ["yad al-jawzā'", "ruka al-Jawzā'", 'Crveni div, mnogo veći od Sunca.'],
    Rigel: ["rijl al-jawzā'", "noga al-Jawzā'", ''],
    Bellatrix: ['', '', 'Na latinskom: „ratnica“.'],
    Mintaka: ['al-minṭaqa', 'pojas', 'Jedna od tri zvijezde Orionovog pojasa.'],
    Alnilam: ['al-niẓām', 'niska bisera', 'Srednja zvijezda Orionovog pojasa.'],
    Alnitak: ['al-niṭāq', 'opasač', 'Jedna od tri zvijezde Orionovog pojasa.'],
    Saiph: ['sayf al-jabbār', 'divov mač', ''],
    Meissa: ['al-maisān', 'ona koja sja', ''],
    'Orionova maglica': ['', '', 'Nije zvijezda: to je oblak u kojem se rađaju nove zvijezde.'],
    Arneb: ['al-arnab', 'zec', ''],
    Nihal: ['al-nihāl', 'deve koje su se napile', ''],
    Cursa: ["kursī al-jawzā'", 'podnožje', ''],
    Aldebaran: ['al-dabarān', 'onaj koji slijedi', 'Preko neba ide za Vlašićima.'],
    Elnath: ['al-naṭḥ', 'rog koji bode', ''],
    Ain: ["al-'ayn", 'oko', ''],
    Vlašići: ['al-thurayyā', 'mnoštvo malih', 'Prebroj ih: većina ljudi vidi šest ili sedam.'],
    Kapela: ["al-'ayyūq", '', 'Na latinskom: „mala koza“. Zimi sja visoko.'],
    Menkalinan: ["mankib dhī al-'inān", 'rame onoga koji drži uzde', ''],
    Mirfak: ['al-mirfaq', 'lakat', ''],
    Alpheratz: ['surrat al-faras', 'konjski pupak', ''],
    Mirach: ["al-mi'zar", 'pojas', ''],
    Almach: ["'anāq al-arḍ", 'karakal, pustinjska mačka', ''],
    Hamal: ['al-ḥamal', 'janje', ''],
    Sheratan: ['al-sharaṭān', 'dva znaka', ''],
    Markab: ['markab', 'sedlo', ''],
    Scheat: ['al-sāq', 'potkoljenica', ''],
    Algenib: ['al-janb', 'bok', ''],
    Enif: ['anf al-faras', 'konjska njuška', ''],
    Matar: ["sa'd maṭar", 'sretna zvijezda kiše', ''],
    Menkar: ['al-minkhar', 'nozdrva', ''],
    Diphda: ["al-ḍifdi'", 'žaba', ''],
    Sadalmelik: ["sa'd al-malik", 'kraljeva sreća', ''],
    Sadalsuud: ["sa'd al-su'ūd", 'najsretniji od sretnih', ''],
    'Deneb Algedi': ['dhanab al-jady', 'jarčev rep', ''],
  };

  const CON_NAME = {
    UMa: 'Veliki medvjed', UMi: 'Mali medvjed', Cas: 'Kasiopeja', Cep: 'Kefej', Dra: 'Zmaj',
    Boo: 'Volar', CrB: 'Sjeverna kruna', Her: 'Herkul', Lyr: 'Lira', Cyg: 'Labud',
    Aql: 'Orao', Oph: 'Zmijonosac', Ser: 'Zmija', Sco: 'Škorpija', Lib: 'Vaga',
    Vir: 'Djevica', Crv: 'Gavran', CVn: 'Lovački psi', Leo: 'Lav', Hya: 'Hidra',
    Gem: 'Blizanci', CMi: 'Mali pas', CMa: 'Veliki pas', Ori: 'Orion', Lep: 'Zec',
    Eri: 'Eridan', Tau: 'Bik', Aur: 'Kočijaš', Per: 'Perzej', And: 'Andromeda',
    Tri: 'Trougao', Ari: 'Ovan', Peg: 'Pegaz', Cet: 'Kit', Aqr: 'Vodolija', Cap: 'Jarac',
  };

  // the shapes to find: their lines, and a line about them
  const FIGURES = [
    { id: 'bigdipper', where: 'na sjeveru, cijele godine', name: 'Velika kola', gen: 'Velikih kola', pl: true, about: 'Sedam sjajnih zvijezda: četiri su kola, tri su ruda.', lines: [['dubhe', 'merak'], ['merak', 'phecda'], ['phecda', 'megrez'], ['megrez', 'dubhe'], ['megrez', 'alioth'], ['alioth', 'mizar'], ['mizar', 'alkaid']], path: ['alkaid', 'mizar', 'alioth', 'megrez', 'dubhe'] },
    { id: 'littledipper', where: 'oko Sjevernjače', name: 'Mala kola', gen: 'Malih kola', pl: true, about: 'Sjevernjača je vrh njihove rude.', lines: [['polaris', 'deumi'], ['deumi', 'epumi'], ['epumi', 'zeumi'], ['zeumi', 'kochab'], ['kochab', 'pherkad'], ['pherkad', 'etumi'], ['etumi', 'zeumi']], path: ['polaris', 'deumi', 'epumi', 'zeumi', 'kochab'] },
    { id: 'cassiopeia', where: 'visoko na sjeveru', name: 'Kasiopeja', gen: 'Kasiopeje', about: 'Veliko slovo W, preko puta Sjevernjače od Velikih kola.', lines: [['caph', 'schedar'], ['schedar', 'gacas'], ['gacas', 'ruchbah'], ['ruchbah', 'segin']], path: ['caph', 'schedar', 'gacas', 'ruchbah', 'segin'] },
    { id: 'orion', where: 'na jugu, zimskim večerima', name: 'Orion', gen: 'Oriona', about: "Arapi su ovog diva zvali al-Jawzā'. Nađi tri zvijezde pojasa.", lines: [['betelgeuse', 'meissa'], ['meissa', 'bellatrix'], ['betelgeuse', 'bellatrix'], ['betelgeuse', 'alnitak'], ['bellatrix', 'mintaka'], ['mintaka', 'alnilam'], ['alnilam', 'alnitak'], ['alnitak', 'saiph'], ['mintaka', 'rigel']], path: ['betelgeuse', 'alnitak', 'alnilam', 'mintaka', 'rigel'] },
    { id: 'taurus', where: 'iznad Oriona, zimi', name: 'Bik', gen: 'Bika', about: 'Aldebaran mu je crveno oko, a Vlašići mu jašu na leđima.', lines: [['gatau', 'detau'], ['detau', 'ain'], ['ain', 'elnath'], ['gatau', 'thtau'], ['thtau', 'aldebaran'], ['aldebaran', 'zetau'], ['gatau', 'latau']], path: ['elnath', 'ain', 'detau', 'gatau', 'thtau', 'aldebaran'] },
    { id: 'leo', where: 'na jugu, proljetnim večerima', name: 'Lav', gen: 'Lava', about: 'Grivu mu čini obrnut upitnik.', lines: [['regulus', 'etleo'], ['etleo', 'algieba'], ['algieba', 'adhafera'], ['adhafera', 'rasalas'], ['rasalas', 'epleo'], ['algieba', 'zosma'], ['zosma', 'denebola'], ['denebola', 'chertan'], ['chertan', 'regulus']], path: ['denebola', 'zosma', 'algieba', 'etleo', 'regulus'] },
    { id: 'cygnus', where: 'visoko, krajem ljeta i u jesen', name: 'Labud', gen: 'Labuda', about: 'Zovu ga i Sjeverni krst. Leti duž Kumove slame.', lines: [['deneb', 'sadr'], ['sadr', 'etcyg'], ['etcyg', 'albireo'], ['decyg', 'sadr'], ['sadr', 'gienah'], ['gienah', 'zecyg']], path: ['deneb', 'sadr', 'etcyg', 'albireo'] },
    { id: 'triangle', where: 'visoko, krajem ljeta i u jesen', name: 'Ljetni trougao', gen: 'Ljetnog trougla', about: 'Vega, Deneb i Altair: tri sjajne zvijezde ljetnih noći.', lines: [['vega', 'deneb'], ['deneb', 'altair'], ['altair', 'vega']], path: ['vega', 'deneb', 'altair'] },
  ];

  // meteor showers: when, and where they seem to come from
  const SHOWERS = [
    { name: 'Quadrantids', m: 0, d0: 1, d1: 5, ra: 15.33, dec: 49.5 },
    { name: 'Perseids', m: 7, d0: 9, d1: 14, ra: 3.2, dec: 58 },
    { name: 'Orionids', m: 9, d0: 19, d1: 23, ra: 6.33, dec: 16 },
    { name: 'Leonids', m: 10, d0: 15, d1: 19, ra: 10.15, dec: 22 },
    { name: 'Geminids', m: 11, d0: 11, d1: 16, ra: 7.55, dec: 32.5 },
  ];

  /** "dan" or "dana", as a number needs it. */
  const danWord = (n) => (n % 10 === 1 && n % 100 !== 11 ? 'dan' : 'dana');
  /** 4600 as "4.600". */
  const thousands = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  const COL = { b: '#cddcff', w: '#f6f6ee', y: '#fff0c4', o: '#ffd9a6', r: '#ffb08a' };

  // ----------------------------------------------------------- helpers --

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  function rgbOf(h) {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mix(a, b, t) {
    const A = rgbOf(a);
    const B = rgbOf(b);
    const k = clamp(t, 0, 1);
    let out = '#';
    for (let i = 0; i < 3; i++) out += Math.round(lerp(A[i], B[i], k)).toString(16).padStart(2, '0');
    return out;
  }
  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }
  function rrect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function disc(g, x, y, r, c) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  function star5(g, x, y, r, c) {
    g.fillStyle = c;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.45 : r;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
    g.fill();
  }
  const wrapPi = (a) => {
    let d = a % TAU;
    if (d > Math.PI) d -= TAU;
    else if (d < -Math.PI) d += TAU;
    return d;
  };
  const num = (v, fb, lo, hi) => (Number.isFinite(v) ? clamp(v, lo, hi) : fb);
  const two = (n) => String(n).padStart(2, '0');
  const hhmm = (ms) => {
    const d = new Date(ms);
    return `${two(d.getHours())}:${two(d.getMinutes())}`;
  };

  /** The time the scene lives in: the real clock, unless a test moves it. */
  function nowMs() {
    const T = window.__nnCalmTest;
    if (T && T.now != null) {
      const v = typeof T.now === 'function' ? T.now() : T.now;
      const n = v instanceof Date ? v.getTime() : Number(v);
      if (Number.isFinite(n)) return n;
    }
    return Date.now();
  }

  // ---------------------------------------------------- the turning sky --

  const jd = (ms) => ms / DAY - 10957.5; // days since 2000 Jan 1.5
  const lstOf = (ms) => ((280.46061837 + 360.98564736629 * jd(ms) + LON) % 360) * RAD;
  /** Altitude and azimuth (from north, eastward), both in radians. */
  function altAz(ra, sinDec, cosDec, lst, out) {
    const ha = lst - ra;
    const ch = Math.cos(ha);
    out.alt = Math.asin(clamp(SIN_LAT * sinDec + COS_LAT * cosDec * ch, -1, 1));
    out.az = Math.atan2(-cosDec * Math.sin(ha), sinDec * COS_LAT - cosDec * ch * SIN_LAT);
    return out;
  }
  function sunRaDec(ms) {
    const d = jd(ms);
    const g = (357.529 + 0.98560028 * d) * RAD;
    const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
    const e = (23.439 - 0.00000036 * d) * RAD;
    return { ra: Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec: Math.asin(Math.sin(e) * Math.sin(L)), lon: L };
  }
  function moonRaDec(ms) {
    const d = jd(ms);
    const L = (218.316 + 13.176396 * d) * RAD;
    const M = (134.963 + 13.064993 * d) * RAD;
    const F = (93.272 + 13.22935 * d) * RAD;
    const lon = L + 6.289 * RAD * Math.sin(M);
    const lat = 5.128 * RAD * Math.sin(F);
    const e = 23.4397 * RAD;
    const ra = Math.atan2(Math.sin(lon) * Math.cos(e) - Math.tan(lat) * Math.sin(e), Math.cos(lon));
    const dec = Math.asin(Math.sin(lat) * Math.cos(e) + Math.cos(lat) * Math.sin(e) * Math.sin(lon));
    const elong = (((lon - sunRaDec(ms).lon) % TAU) + TAU) % TAU;
    return { ra, dec, lit: (1 - Math.cos(elong)) / 2, waxing: elong < Math.PI, age: (elong / TAU) * 29.53 };
  }
  const tmp = { alt: 0, az: 0 };
  function sunAlt(ms) {
    const s = sunRaDec(ms);
    return altAz(s.ra, Math.sin(s.dec), Math.cos(s.dec), lstOf(ms), tmp).alt / RAD;
  }
  /** When the first stars show (the sun 6 degrees down), if it happens within a day. */
  function starsOutAt(from) {
    let prev = sunAlt(from);
    if (prev < -6) return from;
    for (let t = from + 5 * MIN; t < from + DAY; t += 5 * MIN) {
      const a = sunAlt(t);
      if (a < -6 && prev >= -6) return t;
      prev = a;
    }
    return 0;
  }
  /** The galactic plane, as RA and Dec in radians. */
  function galToEq(l, b) {
    const dG = 27.12825 * RAD;
    const aG = 192.85948 * RAD;
    const lN = 122.93192 * RAD;
    const sd = Math.sin(dG) * Math.sin(b) + Math.cos(dG) * Math.cos(b) * Math.cos(lN - l);
    const ra = aG + Math.atan2(Math.cos(b) * Math.sin(lN - l), Math.cos(dG) * Math.sin(b) - Math.sin(dG) * Math.cos(b) * Math.cos(lN - l));
    return [ra, Math.asin(sd)];
  }
  function qibla() {
    const p1 = LAT * RAD;
    const p2 = MAKKAH[0] * RAD;
    const dl = (MAKKAH[1] - LON) * RAD;
    const az = Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl));
    const a = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return { az, km: 6371 * 2 * Math.asin(Math.sqrt(a)) };
  }

  // the land around: hill heights in degrees by azimuth (radians)
  const HOUSE_AZ = 200 * RAD;
  const farHill = (az) => 3.2 + 1.4 * Math.sin(2 * az + 1) + 0.8 * Math.sin(5 * az + 0.3) + 0.45 * Math.sin(9 * az + 2);
  const nearHill = (az) => {
    const d = wrapPi(az - HOUSE_AZ);
    return 1.3 + 0.8 * Math.sin(3 * az + 2.2) + 0.45 * Math.sin(7 * az + 0.7) + 2.4 * Math.exp(-((d / 0.22) ** 2));
  };
  const foreHill = (az) => -5.2 + 1.6 * Math.sin(2 * az + 0.4) + 0.7 * Math.sin(5 * az + 1.9) + 0.35 * Math.sin(11 * az + 0.2);

  // ------------------------------------------------------------- sound --

  /** This app's own little synth, on the kit's output (so mute works). */
  function makeAudio(sound) {
    let ac = null;
    let bus = null;
    let buf = null;
    let amb = null;
    let disposed = false;
    const live = new Set();
    const muted = () => (typeof sound.muted === 'function' ? sound.muted() : false);
    function ready() {
      if (disposed || muted()) return null;
      const a = typeof sound.context === 'function' ? sound.context() : null;
      if (!a) return null;
      if (!bus || ac !== a) {
        ac = a;
        bus = a.createGain();
        bus.connect(sound.output());
        buf = null;
      }
      return a;
    }
    function noiseBuf(a) {
      if (!buf) {
        buf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      return buf;
    }
    function end(src, nodes) {
      live.add(src);
      src.onended = () => {
        live.delete(src);
        for (const n of nodes) n.disconnect();
        if (disposed && !live.size && bus) {
          bus.disconnect();
          bus = null;
        }
      };
    }
    function out(a, node, pan) {
      if (pan && a.createStereoPanner) {
        const p = a.createStereoPanner();
        p.pan.value = clamp(pan, -1, 1);
        node.connect(p);
        p.connect(bus);
        return p;
      }
      node.connect(bus);
      return null;
    }
    function tone(freq, { to = 0, dur = 0.15, vol = 0.05, type = 'sine', when = 0, attack = 0.008, pan = 0 } = {}) {
      const a = ready();
      if (!a) return;
      const t = a.currentTime + when;
      const o = a.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      const p = out(a, g, pan);
      end(o, p ? [o, g, p] : [o, g]);
      o.start(t);
      o.stop(t + dur + 0.03);
    }
    function hiss({ freq = 1500, to = 0, q = 1, dur = 0.2, vol = 0.05, type = 'bandpass', when = 0, attack = 0.005, pan = 0 } = {}) {
      const a = ready();
      if (!a) return;
      const t = a.currentTime + when;
      const src = a.createBufferSource();
      src.buffer = noiseBuf(a);
      const f = a.createBiquadFilter();
      f.type = type;
      f.frequency.setValueAtTime(freq, t);
      if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
      f.Q.value = q;
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f);
      f.connect(g);
      const p = out(a, g, pan);
      end(src, p ? [src, f, g, p] : [src, f, g]);
      src.start(t, Math.random());
      src.stop(t + dur + 0.03);
    }
    /** The long-running bed: a soft wind over the hill. */
    function startBed() {
      if (amb) return;
      const a = ready();
      if (!a) return;
      const t = a.currentTime;
      const src = a.createBufferSource();
      src.buffer = noiseBuf(a);
      src.loop = true;
      const f = a.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 320;
      f.Q.value = 0.6;
      const g = a.createGain();
      g.gain.value = 0;
      const fade = a.createGain();
      fade.gain.setValueAtTime(0, t);
      fade.gain.linearRampToValueAtTime(1, t + 2);
      src.connect(f);
      f.connect(g);
      g.connect(fade);
      fade.connect(bus);
      src.start(t, Math.random());
      end(src, [src, f, g, fade]);
      amb = { a, src, f, g, fade };
    }
    function setBed(wind, pitch) {
      if (!amb) return;
      const t = amb.a.currentTime;
      amb.g.gain.setTargetAtTime(wind * 0.12, t, 1.2);
      amb.f.frequency.setTargetAtTime(pitch, t, 1.5);
    }
    function stopBed(fast) {
      if (!amb) return;
      const { a, src, fade } = amb;
      amb = null;
      const t = a.currentTime;
      fade.gain.cancelScheduledValues(t);
      fade.gain.setValueAtTime(fade.gain.value, t);
      fade.gain.linearRampToValueAtTime(0, t + (fast ? 0.12 : 0.5));
      src.stop(t + (fast ? 0.15 : 0.55));
    }
    return {
      tone,
      hiss,
      startBed,
      stopBed,
      setBed,
      muted,
      hasBed: () => !!amb,
      dispose() {
        disposed = true;
        stopBed(true);
        if (bus && !live.size) {
          bus.disconnect();
          bus = null;
        }
      },
    };
  }

  // ------------------------------------------------------------- mount --

  NNApps.register({
    id: 'stars',
    mount(el, ctx) {
      const store = ctx.store;
      const FONT = ctx.palette.font;
      const audio = makeAudio(ctx.sound);
      let W = 0;
      let H = 0;
      let dpr = 1;
      let s = 1;
      let ox = 0;
      let oy = 0;
      let built = false;

      // what was kept from last time; older or odd values fall back safely
      const raw = store.get('state', null);
      const ok = raw && typeof raw === 'object';
      const S = {
        v: 1,
        heading: ok ? num(raw.heading, 180, -720, 720) : 180,
        found: ok && Array.isArray(raw.found) ? raw.found.filter((f) => FIGURES.some((F) => F.id === f)) : [],
        caught: ok ? num(raw.caught, 0, 0, 1e6) | 0 : 0,
        sats: ok ? num(raw.sats, 0, 0, 1e6) | 0 : 0,
        hints: ok ? num(raw.hints, 0, 0, 99) | 0 : 0,
        light: ok && raw.light === false ? false : true,
      };
      S.heading = ((S.heading % 360) + 360) % 360;
      let dirty = false;
      const save = () => {
        if (!dirty) return;
        dirty = false;
        store.set('state', S);
      };

      const fit = ctx.kit.fitCanvas(el, (w, h) => {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        s = Math.min(w / BW, h / BH);
        ox = (w - BW * s) / 2;
        oy = h - BH * s;
        build();
        if (!raf && !document.hidden) start();
      });
      const g = fit.ctx;
      const setBase = (gg) => gg.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
      const X0 = () => -ox / s;
      const X1 = () => (W - ox) / s;
      const Y0 = () => -oy / s;

      // ------------------------------------------------------ the stars --

      const N = CAT.length;
      const ra = new Float64Array(N);
      const sd = new Float64Array(N);
      const cd = new Float64Array(N);
      const byId = new Map();
      CAT.forEach((c, i) => {
        ra[i] = c[1] * 15 * RAD;
        sd[i] = Math.sin(c[2] * RAD);
        cd[i] = Math.cos(c[2] * RAD);
        byId.set(c[5], i);
      });
      // faint stars behind, the same every night
      const NF = 320;
      const fra = new Float64Array(NF);
      const fsd = new Float64Array(NF);
      const fcd = new Float64Array(NF);
      const fmag = new Float32Array(NF);
      const fcol = [];
      {
        const r = rng(11);
        for (let i = 0; i < NF; i++) {
          fra[i] = r() * TAU;
          const z = r() * 2 - 1;
          fsd[i] = z;
          fcd[i] = Math.sqrt(1 - z * z);
          fmag[i] = 4.5 + r() * 1.1;
          fcol.push(['#e8ecf5', '#dfe6ff', '#fff3d6'][Math.floor(r() * 3)]);
        }
      }
      // the Milky Way's two edges and its core, every 6 degrees
      const MW = [];
      for (let l = 0; l <= 360; l += 6) {
        const lr = l * RAD;
        const cl = Math.cos(lr);
        const w = (7 + 6 * Math.max(0, cl) ** 2 + 1.5 * Math.sin(lr * 3) + 1.4 * Math.sin(lr * 7 + 1) + 0.8 * Math.sin(lr * 13)) * RAD;
        MW.push([galToEq(lr, w), galToEq(lr, -w * 0.9), galToEq(lr, w * 0.42), galToEq(lr, -w * 0.38)]);
      }
      // which figure each line belongs to, for tracing
      const edgeKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
      const EDGE = new Map();
      const traceable = new Set();
      for (const F of FIGURES) {
        F.idx = F.lines.map(([a, b]) => [byId.get(a), byId.get(b)]);
        F.need = Math.min(3, F.lines.length - 1);
        for (const [a, b] of F.idx) {
          const k = edgeKey(a, b);
          if (!EDGE.has(k)) EDGE.set(k, []);
          EDGE.get(k).push(F);
          traceable.add(a);
          traceable.add(b);
        }
      }
      const figOf = (i) => FIGURES.filter((F) => F.idx.some(([a, b]) => a === i || b === i));
      const QIBLA = qibla();

      // where everything is on screen, as of the last paint
      const px = new Float32Array(N);
      const py = new Float32Array(N);
      const pa = new Float32Array(N); // how visible: 0..1
      const pr = new Float32Array(N);
      const twinkle = [];
      let head = S.heading * RAD;

      let PX = 0;
      let PY = 0;
      let PK = 1;
      /** Stereographic view around the heading, centred on the horizon. */
      function project(alt, az) {
        const d = wrapPi(az - head);
        const ca = Math.cos(alt);
        const cc = ca * Math.cos(d);
        if (cc < -0.2) return false;
        const k = 2 / (1 + cc);
        PX = CX + K * k * ca * Math.sin(d);
        PY = HOR - K * k * Math.sin(alt);
        PK = k;
        return true;
      }
      /** The azimuth seen at a screen x on the horizon. */
      const azAtX = (x) => head + 2 * Math.atan((x - CX) / K / 2);
      const xOfAz = (az) => {
        const d = wrapPi(az - head);
        if (Math.abs(d) > 2.6) return null;
        return CX + K * 2 * Math.tan(d / 2);
      };
      const scaleAt = (az) => 2 / (1 + Math.cos(wrapPi(az - head)));

      // ------------------------------------------------------ the world now

      let skyT = nowMs();
      let peek = null; // { base, from, label }
      const skyMs = () => (peek ? peek.base + (nowMs() - peek.from) : nowMs());
      let sunA = 0;
      let sunZ = 0;
      let moon = null;
      let lim = 5; // faintest magnitude showing
      let dl = 0; // daylight 0..1
      let month = 0;
      function readSky() {
        skyT = skyMs();
        const lst = lstOf(skyT);
        const sn = sunRaDec(skyT);
        altAz(sn.ra, Math.sin(sn.dec), Math.cos(sn.dec), lst, tmp);
        sunA = tmp.alt / RAD;
        sunZ = tmp.az;
        const m = moonRaDec(skyT);
        altAz(m.ra, Math.sin(m.dec), Math.cos(m.dec), lst, tmp);
        moon = { alt: tmp.alt, az: tmp.az, lit: m.lit, waxing: m.waxing, age: m.age };
        month = new Date(skyT).getMonth();
        const sa = peek && peek.dark ? -20 : sunA;
        lim = clamp(-1.6 + (-sa - 2) * 0.55, -1.6, 5.2);
        if (moon.alt > 0) lim -= 1.1 * moon.lit * Math.min(1, moon.alt / (10 * RAD));
        dl = clamp((sa + 6) / 10, 0, 1);
      }
      const winterLand = () => month === 11 || month <= 1 || (month === 2 && new Date(skyT).getDate() < 20);

      // ----------------------------------------------------- the painting --

      let viewC = null;
      let paintedAt = -1e9;
      let paintT = -1;
      let paintKey = '';
      const bands = []; // [yTop, colour] of the sky's flat bands
      function full() {
        const c = canvas(W * dpr, H * dpr);
        const gg = c.getContext('2d');
        setBase(gg);
        return { c, g: gg };
      }
      function sprite(wb, hb) {
        const c = canvas(wb * s * dpr, hb * s * dpr);
        const gg = c.getContext('2d');
        gg.setTransform(s * dpr, 0, 0, s * dpr, 0, 0);
        return { c, g: gg };
      }
      const CLOUDS = [];
      function buildClouds() {
        CLOUDS.length = 0;
        const r = rng(5);
        for (let k = 0; k < 7; k++) {
          const w = 90 + r() * 90;
          const h = w * 0.42;
          const sp = sprite(w, h);
          const gg = sp.g;
          const bumps = 3 + Math.floor(r() * 3);
          gg.fillStyle = '#eef4fa';
          rrect(gg, 0, h * 0.55, w, h * 0.45, h * 0.22);
          gg.fill();
          for (let b = 0; b < bumps; b++) {
            const bx = w * (0.18 + (0.64 * b) / Math.max(1, bumps - 1));
            const br = h * (0.28 + r() * 0.22);
            disc(gg, bx, h - br - h * 0.08, br, '#ffffff');
          }
          gg.fillStyle = '#ffffff';
          rrect(gg, 0, h * 0.5, w, h * 0.3, h * 0.15);
          gg.fill();
          gg.fillStyle = '#dfe9f3';
          rrect(gg, w * 0.05, h * 0.84, w * 0.9, h * 0.16, h * 0.08);
          gg.fill();
          CLOUDS.push({ c: sp.c, w, h, az: r() * TAU, alt: (14 + r() * 20) * RAD });
        }
      }
      function drawClouds() {
        if (dl < 0.15) return;
        const drift = ((skyMs() / 1000) % 1e6) * 0.0011; // slowly round the sky
        g.globalAlpha = Math.min(1, (dl - 0.15) * 1.6) * 0.95;
        for (const c of CLOUDS) {
          if (!project(c.alt, c.az + drift)) continue;
          const k = Math.min(1.6, PK);
          if (PX < X0() - c.w * k || PX > X1() + c.w * k) continue;
          g.drawImage(c.c, PX - (c.w * k) / 2, PY - (c.h * k) / 2, c.w * k, c.h * k);
        }
        g.globalAlpha = 1;
      }

      function build() {
        built = true;
        buildClouds();
        viewC = full();
        paint();
      }

      /** Sky colours at the top and at the horizon, from the sun's height. */
      function skyPair(a) {
        const stops = [
          [-18, '#070d24', '#111c3e'],
          [-12, '#0a1431', '#1a2a55'],
          [-7, '#13275a', '#34507f'],
          [-3, '#22427c', '#c9876f'],
          [0, '#3566a3', '#eaa877'],
          [5, '#4a86c3', '#b4d4ea'],
          [20, '#5a9ad6', '#b9dcf2'],
        ];
        if (a <= stops[0][0]) return [stops[0][1], stops[0][2]];
        for (let i = 1; i < stops.length; i++) {
          if (a <= stops[i][0]) {
            const k = (a - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
            return [mix(stops[i - 1][1], stops[i][1], k), mix(stops[i - 1][2], stops[i][2], k)];
          }
        }
        return [stops[stops.length - 1][1], stops[stops.length - 1][2]];
      }

      function paint() {
        readSky();
        paintedAt = nowMs();
        paintT = t;
        paintKey = key();
        const gg = viewC.g;
        gg.setTransform(1, 0, 0, 1, 0, 0);
        gg.clearRect(0, 0, viewC.c.width, viewC.c.height);
        setBase(gg);
        const x0 = X0() - 2;
        const x1 = X1() + 2;
        const y0 = Y0() - 2;
        // the sky in flat bands, lighter toward the horizon
        const [top, low] = skyPair(peek && peek.dark ? -20 : sunA);
        bands.length = 0;
        const NB = 9;
        for (let i = 0; i < NB; i++) {
          const f = i / (NB - 1);
          const yA = lerp(y0, HOR + 4, Math.pow(f, 0.75));
          const yB = lerp(y0, HOR + 4, Math.pow((i + 1) / (NB - 1), 0.75));
          const c = mix(top, low, Math.pow(f, 1.8));
          bands.push([yA, c]);
          gg.fillStyle = c;
          gg.fillRect(x0, yA, x1 - x0, Math.max(1, yB - yA + 1));
        }
        const lst = lstOf(skyT);
        // the Milky Way, two flat shades, only when it is really dark
        if (lim > 4.2) {
          const k = clamp((lim - 4.2) / 0.8, 0, 1);
          for (let layer = 0; layer < 2; layer++) {
            gg.fillStyle = layer ? mix(bands[2][1], '#c9d3ee', 0.12 * k) : mix(bands[2][1], '#c9d3ee', 0.07 * k);
            gg.beginPath();
            for (let i = 0; i < MW.length - 1; i++) {
              const q = [];
              let good = true;
              for (const [p, j] of [[MW[i], layer ? 2 : 0], [MW[i + 1], layer ? 2 : 0], [MW[i + 1], layer ? 3 : 1], [MW[i], layer ? 3 : 1]]) {
                const e = p[j];
                altAz(e[0], Math.sin(e[1]), Math.cos(e[1]), lst, tmp);
                if (tmp.alt < -0.15 || !project(tmp.alt, tmp.az)) {
                  good = false;
                  break;
                }
                q.push(PX, PY);
              }
              if (!good) continue;
              if (Math.abs(q[0] - q[2]) > 300 || Math.abs(q[0] - q[4]) > 300) continue;
              gg.moveTo(q[0], q[1]);
              gg.lineTo(q[2], q[3]);
              gg.lineTo(q[4], q[5]);
              gg.lineTo(q[6], q[7]);
              gg.closePath();
            }
            gg.fill();
          }
        }
        // faint stars
        if (lim > 4.4) {
          for (let i = 0; i < NF; i++) {
            const a = clamp((lim - fmag[i]) / 0.7, 0, 1);
            if (a <= 0) continue;
            altAz(fra[i], fsd[i], fcd[i], lst, tmp);
            if (tmp.alt < 0 || !project(tmp.alt, tmp.az) || PY < y0 || PX < x0 || PX > x1) continue;
            gg.globalAlpha = a * 0.7;
            gg.fillStyle = fcol[i];
            gg.fillRect(PX - 0.6, PY - 0.6, 1.2, 1.2);
          }
          gg.globalAlpha = 1;
        }
        // the catalogue
        twinkle.length = 0;
        for (let i = 0; i < N; i++) {
          const mag = CAT[i][3];
          pa[i] = 0;
          altAz(ra[i], sd[i], cd[i], lst, tmp);
          if (tmp.alt < -0.02 || !project(tmp.alt, tmp.az)) continue;
          px[i] = PX;
          py[i] = PY;
          const a = clamp((lim - mag) / 0.6, 0, 1);
          if (a <= 0 || PY < y0 - 5 || PX < x0 - 5 || PX > x1 + 5) continue;
          pa[i] = a;
          const r = clamp(2.9 - 0.5 * mag, 0.75, 3.4);
          pr[i] = r;
          gg.globalAlpha = a;
          if (CAT[i][5] === 'nebula') {
            // the nebula: a small soft-edged patch, painted flat
            gg.fillStyle = mix(bands[3][1], '#b9c7ea', 0.35);
            gg.beginPath();
            gg.ellipse(PX, PY, 4.5, 3.2, 0.5, 0, TAU);
            gg.fill();
            disc(gg, PX, PY, 1, COL.b);
          } else if (r < 1.3) {
            gg.fillStyle = COL[CAT[i][4]];
            gg.fillRect(PX - r, PY - r, r * 2, r * 2);
          } else disc(gg, PX, PY, r, COL[CAT[i][4]]);
          if (mag < 2.6 && a > 0.9 && PY < HOR - 30) twinkle.push(i);
        }
        gg.globalAlpha = 1;
        // the figures already found: their lines and names
        if (lim > 0.5) {
          gg.strokeStyle = '#ffe3a0';
          gg.lineWidth = 1.4;
          gg.lineCap = 'round';
          for (const F of FIGURES) {
            if (!S.found.includes(F.id)) continue;
            gg.globalAlpha = 0.55;
            gg.beginPath();
            let n = 0;
            let sx = 0;
            let sy = 0;
            let minY = 1e9;
            for (const [a, b] of F.idx) {
              if (!pa[a] || !pa[b]) continue;
              const dx = px[b] - px[a];
              const dy = py[b] - py[a];
              const len = Math.hypot(dx, dy);
              if (len > 420) continue;
              const ra0 = (pr[a] + 3) / len;
              const rb0 = (pr[b] + 3) / len;
              gg.moveTo(px[a] + dx * ra0, py[a] + dy * ra0);
              gg.lineTo(px[b] - dx * rb0, py[b] - dy * rb0);
              sx += px[a] + px[b];
              sy += py[a] + py[b];
              minY = Math.max(minY === 1e9 ? 0 : minY, Math.max(py[a], py[b]));
              n += 2;
            }
            gg.stroke();
            if (n >= 4) {
              gg.globalAlpha = 0.85;
              gg.fillStyle = '#ffe3a0';
              gg.font = `600 12px ${FONT}`;
              gg.textAlign = 'center';
              gg.textBaseline = 'top';
              const ly = Math.min(HOR - 40, minY + 12);
              gg.fillText(F.name, sx / n, ly);
            }
          }
          gg.globalAlpha = 1;
        }
        // the moon and the sun
        if (moon.alt > -0.02 && project(moon.alt, moon.az)) drawMoon(gg, PX, PY, 15);
        const sn = sunRaDec(skyT);
        altAz(sn.ra, Math.sin(sn.dec), Math.cos(sn.dec), lst, tmp);
        if (!(peek && peek.dark) && tmp.alt > -0.02 && project(tmp.alt, tmp.az)) {
          disc(gg, PX, PY, 18, '#ffd966');
          disc(gg, PX, PY, 12.5, '#fff0b0');
        }
        paintLand(gg, x0, x1);
        paintUI(gg);
      }

      function drawMoon(gg, x, y, r) {
        if (dl < 0.5) {
          gg.globalAlpha = 1 - dl * 2;
          disc(gg, x, y, r, mix(bandAt(y), '#ffffff', 0.1));
          gg.globalAlpha = 1;
        }
        const f = moon.lit;
        if (f < 0.02) return;
        const side = moon.waxing ? 1 : -1;
        const lit = dl > 0.6 ? '#f4f1e8' : '#f3ecd4';
        gg.fillStyle = lit;
        gg.beginPath();
        for (let i = 0; i <= 24; i++) {
          const a = -Math.PI / 2 + (i / 24) * Math.PI;
          gg.lineTo(x + side * r * Math.cos(a), y + r * Math.sin(a));
        }
        for (let i = 24; i >= 0; i--) {
          const a = -Math.PI / 2 + (i / 24) * Math.PI;
          gg.lineTo(x + side * (1 - 2 * f) * r * Math.cos(a), y + r * Math.sin(a));
        }
        gg.closePath();
        gg.fill();
        // a few flat grey seas, on the lit part only
        gg.save();
        gg.clip();
        disc(gg, x - r * 0.25, y - r * 0.3, r * 0.28, '#dcd5c0');
        disc(gg, x + r * 0.3, y - r * 0.05, r * 0.22, '#dcd5c0');
        disc(gg, x - r * 0.05, y + r * 0.4, r * 0.18, '#dcd5c0');
        gg.restore();
      }

      // ------------------------------------------------------- the land --

      const PINES = (() => {
        const r = rng(7);
        const out = [];
        for (let i = 0; i < 46; i++) {
          const az = r() * TAU;
          if (Math.abs(wrapPi(az - HOUSE_AZ)) < 0.13) continue;
          const k = r();
          out.push({ az, h: 2.2 + r() * 2.6, far: k < 0.35, fore: k > 0.82 });
        }
        return out;
      })();
      let houseAt = null;
      let qiblaAt = null;

      function ridge(gg, x0, x1, hill, colour) {
        gg.fillStyle = colour;
        gg.beginPath();
        gg.moveTo(x0, BH + 2);
        for (let x = x0; x <= x1 + 8; x += 8) {
          const az = azAtX(x);
          const h = hill(az) * RAD;
          const k = scaleAt(az);
          gg.lineTo(x, HOR - K * k * Math.sin(h));
        }
        gg.lineTo(x1 + 8, BH + 2);
        gg.closePath();
        gg.fill();
      }
      const hillY = (hill, az) => HOR - K * scaleAt(az) * Math.sin(hill(az) * RAD);

      function pine(gg, x, y, hp, c) {
        const w = hp * 0.42;
        gg.fillStyle = c;
        gg.beginPath();
        for (let t = 0; t < 3; t++) {
          const top = y - hp + t * hp * 0.24;
          const bot = y - hp * 0.18 + t * hp * 0.03 - (2 - t) * hp * 0.2;
          const ww = w * (0.55 + t * 0.25);
          gg.moveTo(x, top);
          gg.lineTo(x + ww, bot);
          gg.lineTo(x - ww, bot);
          gg.closePath();
        }
        gg.fill();
        gg.fillRect(x - hp * 0.05, y - hp * 0.2, hp * 0.1, hp * 0.22);
      }

      function paintLand(gg, x0, x1) {
        const snow = winterLand();
        const N0 = snow ? ['#24304d', '#2f3d5f', '#0c1322', '#3a4a70'] : ['#141e33', '#192540', '#080d18', '#1f2d4a'];
        const D0 = snow ? ['#cbd6e3', '#e3e9f1', '#3d5a4a', '#f1f4f8'] : ['#89ad74', '#77a35e', '#2f5a3a', '#86b06a'];
        const far = mix(N0[0], D0[0], dl);
        const near = mix(N0[1], D0[1], dl);
        const tree = mix(N0[2], D0[2], dl);
        const fore = mix(N0[3], D0[3], dl);
        const treeFar = mix(tree, far, 0.35);
        ridge(gg, x0, x1, farHill, far);
        for (const p of PINES) {
          if (!p.far) continue;
          const x = xOfAz(p.az);
          if (x == null || x < x0 - 30 || x > x1 + 30) continue;
          pine(gg, x, hillY(farHill, p.az) + 3, K * scaleAt(p.az) * p.h * 0.7 * RAD, treeFar);
        }
        ridge(gg, x0, x1, nearHill, near);
        // the house on its hill, with its window
        houseAt = null;
        const hx = xOfAz(HOUSE_AZ);
        if (hx != null && hx > x0 - 80 && hx < x1 + 80) {
          const k = scaleAt(HOUSE_AZ);
          const u = (K * k * RAD) / 1.6; // one unit of the house
          const hy = hillY(nearHill, HOUSE_AZ) + 3 * u;
          const wall = mix('#2d3346', '#e8d9bd', dl);
          const roof = mix('#211d2a', '#b04a3a', dl);
          const lightOn = S.light && dl < 0.7;
          gg.fillStyle = wall;
          gg.fillRect(hx - 9 * u, hy - 11 * u, 18 * u, 11 * u);
          gg.fillStyle = roof;
          gg.beginPath();
          gg.moveTo(hx - 11 * u, hy - 10.5 * u);
          gg.lineTo(hx, hy - 18 * u);
          gg.lineTo(hx + 11 * u, hy - 10.5 * u);
          gg.closePath();
          gg.fill();
          if (snow) {
            gg.fillStyle = mix('#c9d3e2', '#f6f8fb', dl);
            gg.beginPath();
            gg.moveTo(hx - 11 * u, hy - 10.5 * u);
            gg.lineTo(hx, hy - 18 * u);
            gg.lineTo(hx + 11 * u, hy - 10.5 * u);
            gg.lineTo(hx + 9 * u, hy - 11.5 * u);
            gg.lineTo(hx, hy - 16.6 * u);
            gg.lineTo(hx - 9 * u, hy - 11.5 * u);
            gg.closePath();
            gg.fill();
          }
          gg.fillStyle = roof;
          gg.fillRect(hx + 4 * u, hy - 18 * u, 2.4 * u, 4.5 * u);
          gg.fillStyle = mix('#1b1820', '#7a5534', dl);
          gg.fillRect(hx + 3 * u, hy - 6.5 * u, 3.4 * u, 6.5 * u);
          const win = lightOn ? '#f6cf6e' : mix('#151a28', '#9fbfd8', dl);
          gg.fillStyle = win;
          gg.fillRect(hx - 6.5 * u, hy - 8 * u, 5 * u, 4.2 * u);
          gg.fillStyle = mix('#2d3346', '#f4efe4', dl);
          gg.fillRect(hx - 4.25 * u, hy - 8 * u, 0.5 * u, 4.2 * u);
          gg.fillRect(hx - 6.5 * u, hy - 6.1 * u, 5 * u, 0.5 * u);
          houseAt = { x: hx, y: hy - 9 * u, r: 13 * u };
        }
        for (const p of PINES) {
          if (p.far || p.fore) continue;
          const x = xOfAz(p.az);
          if (x == null || x < x0 - 30 || x > x1 + 30) continue;
          pine(gg, x, hillY(nearHill, p.az) + 4, K * scaleAt(p.az) * p.h * RAD, tree);
        }
        // the snow bank (or grass) right in front, with a few big pines on it
        ridge(gg, x0, x1, foreHill, fore);
        for (const p of PINES) {
          if (!p.fore) continue;
          const x = xOfAz(p.az);
          if (x == null || x < x0 - 60 || x > x1 + 60) continue;
          pine(gg, x, hillY(foreHill, p.az) + 6, K * scaleAt(p.az) * (p.h + 3.5) * RAD, tree);
        }
        // the four directions and the Qibla, on the ground
        gg.font = `600 13px ${FONT}`;
        gg.textAlign = 'center';
        gg.textBaseline = 'middle';
        const label = mix('#aab6d0', '#3d4a3a', dl);
        const names = ['S', 'SI', 'I', 'JI', 'J', 'JZ', 'Z', 'SZ'];
        for (let i = 0; i < 8; i++) {
          const x = xOfAz(i * 45 * RAD);
          if (x == null || x < x0 + 10 || x > x1 - 10) continue;
          gg.globalAlpha = i % 2 ? 0.55 : 0.9;
          gg.fillStyle = label;
          gg.fillText(names[i], x, HOR + 44);
        }
        gg.globalAlpha = 1;
        qiblaAt = null;
        const qx = xOfAz(QIBLA.az);
        if (qx != null && qx > x0 + 20 && qx < x1 - 20) {
          const y = HOR + 76;
          gg.fillStyle = '#1d1b1c';
          gg.fillRect(qx - 7, y - 16, 14, 13);
          gg.fillStyle = '#c9a24a';
          gg.fillRect(qx - 7, y - 13, 14, 2);
          gg.fillStyle = label;
          gg.font = `600 12px ${FONT}`;
          gg.fillText('Kibla', qx, y + 6);
          qiblaAt = { x: qx, y: y - 4 };
        }
      }

      // ------------------------------------------------- counters and notes

      const UI = { fx: 16, fy: 552, fw: 0, sx: 0, sw: 0 };
      function paintUI(gg) {
        const n = S.found.length;
        gg.font = `600 13px ${FONT}`;
        const text = `Sazviježđa: ${n} od ${FIGURES.length}`;
        const tw = gg.measureText(text).width;
        UI.fw = tw + 30 + FIGURES.length * 10;
        gg.globalAlpha = 0.82;
        gg.fillStyle = '#0d1428';
        rrect(gg, UI.fx, UI.fy, UI.fw, 32, 16);
        gg.fill();
        gg.globalAlpha = 1;
        gg.fillStyle = '#f2ead6';
        gg.textAlign = 'left';
        gg.textBaseline = 'middle';
        gg.fillText(text, UI.fx + 14, UI.fy + 16.5);
        FIGURES.forEach((F, i) => {
          const x = UI.fx + 22 + tw + i * 10;
          if (S.found.includes(F.id)) star5(gg, x, UI.fy + 16, 4.6, '#ffd966');
          else disc(gg, x, UI.fy + 16, 1.8, '#7c86a3');
        });
        if (S.caught > 0) {
          const t2 = `Zvijezde padalice: ${S.caught}`;
          const w2 = gg.measureText(t2).width + 44;
          UI.sw = w2;
          UI.sx = 1008 - w2;
          gg.globalAlpha = 0.82;
          gg.fillStyle = '#0d1428';
          rrect(gg, UI.sx, UI.fy, w2, 32, 16);
          gg.fill();
          gg.globalAlpha = 1;
          star5(gg, UI.sx + 18, UI.fy + 16, 6, '#ffd966');
          gg.fillStyle = '#f2ead6';
          gg.fillText(t2, UI.sx + 30, UI.fy + 16.5);
        } else UI.sw = 0;
      }

      const key = () => `${Math.round(head * 1000)}|${S.found.join()}|${S.caught}|${S.light}|${peek ? 1 : 0}|${W}x${H}`;

      // ------------------------------------------------------ moving things

      const shoot = { on: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, age: 0, len: 0, lastX: 0, lastY: 0, gone: -9 };
      let shootClock = 8 + Math.random() * 20;
      const sat = { on: false, x0: 0, y0: 0, x1: 0, y1: 0, t: 0, dur: 1, x: 0, y: 0 };
      let satClock = 60 + Math.random() * 120;
      const pops = [];
      let card = null; // { c, w, h, x, y, until }
      let tip = null;
      let hint = null;
      let hintLines = null; // { F, until }
      let flash = null; // { F, until }
      let note = null; // the day note: { c, w, h, x, y, text }
      let trace = null; // { path: [i], fx, fy }
      let traceFade = null; // { path, until }
      let drag = null;
      let touchedAt = -10;
      let spin = 0; // turning on after a flick, radians per second

      function showerNow() {
        const d = new Date(skyT);
        return SHOWERS.find((sh) => sh.m === d.getMonth() && d.getDate() >= sh.d0 && d.getDate() <= sh.d1) || null;
      }
      function spawnShoot() {
        const sh = showerNow();
        let x = X0() + 80 + Math.random() * (X1() - X0() - 160);
        let y = 110 + Math.random() * 230;
        let ang = (25 + Math.random() * 130) * RAD;
        if (sh) {
          altAz(sh.ra * 15 * RAD, Math.sin(sh.dec * RAD), Math.cos(sh.dec * RAD), lstOf(skyT), tmp);
          if (tmp.alt > 0 && project(tmp.alt, tmp.az)) {
            ang = Math.atan2(y - PY, x - PX);
            if (Math.hypot(x - PX, y - PY) < 60) {
              x += Math.cos(ang) * 60;
              y += Math.sin(ang) * 60;
            }
          }
        }
        const v = 700 + Math.random() * 450;
        Object.assign(shoot, { on: true, x, y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, life: 0.5 + Math.random() * 0.4, age: 0, len: 90 + Math.random() * 70 });
      }
      function spawnSat() {
        const left = Math.random() < 0.5;
        const xa = left ? X0() - 10 : X1() + 10;
        const xb = left ? X1() + 10 : X0() - 10;
        Object.assign(sat, { on: true, x0: xa, y0: 140 + Math.random() * 200, x1: xb, y1: 100 + Math.random() * 220, t: 0, dur: 45 + Math.random() * 25 });
        sat.x = sat.x0;
        sat.y = sat.y0;
      }

      /** A small card: a title, and up to three lines under it. */
      function openCard(title, lines, x, y, secs = 7, y2 = null) {
        const gg0 = viewC.g;
        gg0.font = `600 15px ${FONT}`;
        let w = gg0.measureText(title).width + 32;
        gg0.font = `400 13px ${FONT}`;
        for (const l of lines) w = Math.max(w, gg0.measureText(l).width + 32);
        w = Math.min(460, Math.max(160, w));
        const h = 40 + lines.length * 20;
        const sp = sprite(w, h);
        const gg = sp.g;
        gg.fillStyle = '#0d1428';
        rrect(gg, 0, 0, w, h, 12);
        gg.fill();
        gg.fillStyle = '#f6efdc';
        rrect(gg, 2, 2, w - 4, h - 4, 10);
        gg.fill();
        gg.fillStyle = '#1f2a44';
        gg.textAlign = 'left';
        gg.textBaseline = 'middle';
        gg.font = `600 15px ${FONT}`;
        gg.fillText(title, 16, 21);
        gg.font = `400 13px ${FONT}`;
        lines.forEach((l, i) => {
          gg.fillStyle = i === 0 && lines.length > 1 ? '#6b5a44' : '#33405e';
          gg.fillText(l, 16, 44 + i * 20, w - 28);
        });
        const cx = clamp(x - w / 2, X0() + 10, X1() - 10 - w);
        let cy = y < 300 ? y + 22 : y - 22 - h;
        if (y2 != null) cy = y - 22 - h >= 80 ? y - 22 - h : y2 + 34;
        card = { c: sp.c, w, h, x: cx, y: clamp(cy, 80, 540 - h), until: t + secs };
      }

      function listCard() {
        const w = 400;
        const h = 52 + FIGURES.length * 24;
        const sp = sprite(w, h);
        const gg = sp.g;
        gg.fillStyle = '#0d1428';
        rrect(gg, 0, 0, w, h, 12);
        gg.fill();
        gg.fillStyle = '#f6efdc';
        rrect(gg, 2, 2, w - 4, h - 4, 10);
        gg.fill();
        gg.textAlign = 'left';
        gg.textBaseline = 'middle';
        gg.fillStyle = '#1f2a44';
        gg.font = `600 15px ${FONT}`;
        gg.fillText(`Pronađena sazviježđa: ${S.found.length} od ${FIGURES.length}`, 16, 22);
        FIGURES.forEach((F, k) => {
          const y = 50 + k * 24;
          const got = S.found.includes(F.id);
          if (got) star5(gg, 24, y, 7, '#e8b830');
          else disc(gg, 24, y, 3, '#a9b1c4');
          gg.font = `600 13px ${FONT}`;
          gg.fillStyle = got ? '#1f2a44' : '#5b6a88';
          gg.fillText(F.name, 40, y);
          if (!got) {
            const nw = gg.measureText(F.name).width;
            gg.font = `400 13px ${FONT}`;
            gg.fillStyle = '#8a93a8';
            gg.fillText(`· ${F.where}`, 46 + nw, y, w - 60 - nw);
          }
        });
        card = { c: sp.c, w, h, x: UI.fx, y: UI.fy - 10 - h, until: t + 10 };
        audio.tone(660, { dur: 0.3, vol: 0.025 });
      }

      function starCard(i) {
        const c = CAT[i];
        const name = c[6];
        const figs = figOf(i);
        const F = figs.find((f) => !S.found.includes(f.id)) || figs[0];
        const con = CON_NAME[c[0]] || '';
        const open = F && !S.found.includes(F.id);
        const lines = [];
        if (name && NAMES[name]) {
          const [ar, mean, more] = NAMES[name];
          if (ar && mean) lines.push(`Od arapskog ${ar}: „${mean}“`);
          else if (ar) lines.push(`Arapski: ${ar}`);
          if (more) lines.push(more);
          if (F) lines.push(`Dio ${F.gen}.${open ? ' Spoji zvijezde prstom!' : ''}`);
          else if (con) lines.push(`Sazviježđe: ${con}`);
          openCard(name, lines, px[i], py[i]);
        } else {
          if (open) lines.push('Spoji zvijezde prstom i pronađi sazviježđe!');
          else if (F) lines.push(F.about);
          else if (con) lines.push(`Sazviježđe: ${con}`);
          openCard(F ? `Zvijezda iz ${F.gen}` : 'Zvijezda', lines, px[i], py[i]);
        }
        if (F && !S.found.includes(F.id)) hintLines = { F, until: t + 5 };
        const mag = c[3];
        audio.tone(1500 - mag * 120, { dur: 0.6, vol: 0.035, attack: 0.01, pan: (px[i] - 512) / 700 });
        audio.tone((1500 - mag * 120) * 1.5, { dur: 0.4, vol: 0.012, when: 0.05, pan: (px[i] - 512) / 700 });
      }

      function moonCard() {
        const f = moon.lit;
        const age = moon.age;
        let phase;
        if (f < 0.03) phase = 'Mlađak: Mjesec se skoro ne vidi';
        else if (f > 0.97) phase = 'Pun mjesec, arapski badr';
        else if (moon.waxing) phase = f < 0.45 ? 'Hilal, tanki mladi mjesec' : f < 0.55 ? 'Prva četvrt' : 'Raste i svake noći je sve puniji';
        else phase = f < 0.45 ? 'Stari mjesec, tanki srp' : f < 0.55 ? 'Zadnja četvrt' : 'Opada i svake noći je sve tanji';
        const days = Math.max(1, Math.round(age));
        openCard('Mjesec', [phase, `Osvijetljen ${Math.round(f * 100)}% · ${days} ${danWord(days)} od mlađaka`], PX, PY);
        audio.tone(520, { dur: 0.8, vol: 0.03, attack: 0.02 });
      }

      function figureFound(F) {
        S.found.push(F.id);
        dirty = true;
        save();
        flash = { F, until: t + 2.5 };
        paint();
        let top = 1e9;
        let bot = -1e9;
        let cx = 0;
        let n = 0;
        for (const [a, b] of F.idx) {
          for (const i of [a, b]) {
            if (!pa[i]) continue;
            top = Math.min(top, py[i]);
            bot = Math.max(bot, py[i]);
            cx += px[i];
            n++;
          }
        }
        const title = `Bravo, to ${F.pl ? 'su' : 'je'} ${F.name}!`;
        if (n) openCard(title, [F.about], cx / n, top, 8, bot);
        else openCard(title, [F.about], 512, 300, 8);
        audio.tone(660, { dur: 0.5, vol: 0.04 });
        audio.tone(880, { dur: 0.5, vol: 0.035, when: 0.14 });
        audio.tone(1320, { dur: 0.9, vol: 0.03, when: 0.28 });
        audio.hiss({ freq: 6000, dur: 0.6, vol: 0.012, q: 2, when: 0.28 });
      }

      /** After each new star in a trace: do its last lines make a figure? */
      function checkTrace() {
        const p = trace.path;
        if (p.length < 2) return;
        let cands = EDGE.get(edgeKey(p[p.length - 2], p[p.length - 1]));
        if (!cands) return;
        cands = cands.slice();
        let n = 1;
        for (let j = p.length - 2; j > 0 && cands.length; j--) {
          const more = EDGE.get(edgeKey(p[j - 1], p[j]));
          if (!more) break;
          const both = cands.filter((F) => more.includes(F));
          if (!both.length) break;
          cands = both;
          n++;
        }
        for (const F of cands) {
          if (S.found.includes(F.id)) continue;
          if (n >= F.need) {
            figureFound(F);
            return;
          }
        }
      }

      /** The day note: when the stars come out, and a way to peek. */
      function makeNote() {
        note = null;
        if (peek || sunA < -6) return;
        const at = starsOutAt(nowMs());
        const title = at ? `Zvijezde izlaze u ${hhmm(at)}` : 'Ljeto je: nebo ostaje svijetlo cijelu noć';
        const sub = 'Dodirni ovdje i pogledaj večerašnje nebo';
        const gg0 = viewC.g;
        gg0.font = `600 17px ${FONT}`;
        let w = Math.max(300, gg0.measureText(title).width + 48);
        gg0.font = `400 13px ${FONT}`;
        w = Math.ceil(Math.max(w, gg0.measureText(sub).width + 60));
        const h = 66;
        const sp = sprite(w, h);
        const gg = sp.g;
        gg.fillStyle = '#25426f';
        rrect(gg, 0, 0, w, h, 14);
        gg.fill();
        gg.fillStyle = '#f6efdc';
        rrect(gg, 2, 2, w - 4, h - 4, 12);
        gg.fill();
        star5(gg, 26, 24, 7, '#e8b830');
        gg.fillStyle = '#1f2a44';
        gg.font = `600 17px ${FONT}`;
        gg.textAlign = 'left';
        gg.textBaseline = 'middle';
        gg.fillText(title, 42, 25);
        gg.font = `400 13px ${FONT}`;
        gg.fillStyle = '#5b6a88';
        gg.fillText(sub, 42, 47);
        note = { c: sp.c, w, h, x: 512 - w / 2, y: 110, text: title, at };
      }
      function startPeek() {
        const at = note && note.at ? note.at + 75 * MIN : (() => {
          const d = new Date(nowMs());
          d.setHours(23, 59, 0, 0);
          return d.getTime();
        })();
        peek = { base: at, from: nowMs(), dark: !(note && note.at), label: `Večeras u ${hhmm(at)} · dodirni ovdje za povratak`, until: t + 90 };
        note = null;
        card = null;
        paint();
        audio.tone(440, { to: 660, dur: 0.4, vol: 0.03 });
      }
      function endPeek() {
        peek = null;
        paint();
        makeNote();
        audio.tone(660, { to: 440, dur: 0.4, vol: 0.03 });
      }

      // --------------------------------------------------------- the frame --

      let t = 0;
      let raf = 0;
      let lastDraw = 0;
      let lastNow = 0;
      let perfSum = 0;
      let perfN = 0;
      let perfMax = 0;
      let owlClock = 30 + Math.random() * 40;
      let birdClock = 5;
      let cricketClock = 1;
      let bedClock = 0;
      let noteClock = 0;

      function frame(dt) {
        const t0 = performance.now();
        t += dt;
        // turning: a flick keeps going a little
        if (!drag && Math.abs(spin) > 0.002) {
          head += spin * dt;
          spin *= Math.pow(0.04, dt);
          if (Math.abs(spin) < 0.01) {
            spin = 0;
            S.heading = Math.round((((head / RAD) % 360) + 360) % 360);
            dirty = true;
          }
        }
        // while turning, the sky is repainted at most 15 times a second
        const turning = drag || spin;
        if (nowMs() - paintedAt > REPAINT_S * 1000 || (key() !== paintKey && (!turning || t - paintT >= 0.065))) paint();
        if (peek && t > peek.until) endPeek();
        noteClock -= dt;
        if (noteClock <= 0) {
          noteClock = 30;
          if (!peek) makeNote();
        }

        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(viewC.c, 0, 0);
        setBase(g);
        drawClouds();

        // a few bright stars twinkle: a flat dimming now and then
        if (twinkle.length && lim > 1) {
          for (let j = 0; j < twinkle.length; j++) {
            const i = twinkle[j];
            const w = Math.sin(t * (3.1 + (j % 5) * 0.7) + j * 2.3) * Math.sin(t * 1.3 + j);
            if (w < 0.55) continue;
            g.globalAlpha = (w - 0.55) * 1.3;
            g.fillStyle = bandAt(py[i]);
            g.beginPath();
            g.arc(px[i], py[i], pr[i] + 0.4, 0, TAU);
            g.fill();
          }
          g.globalAlpha = 1;
        }

        // the lines of a figure, as a hint or as it is found
        const show = flash && t < flash.until ? flash : hintLines && t < hintLines.until ? hintLines : null;
        if (show) {
          const isFlash = show === flash;
          g.strokeStyle = '#ffe3a0';
          g.lineWidth = isFlash ? 2.4 : 1.4;
          g.globalAlpha = isFlash ? 0.6 + 0.4 * Math.sin(t * 9) : 0.4 * Math.min(1, show.until - t);
          if (!isFlash) g.setLineDash([5, 6]);
          g.beginPath();
          for (const [a, b] of show.F.idx) {
            if (!pa[a] || !pa[b]) continue;
            g.moveTo(px[a], py[a]);
            g.lineTo(px[b], py[b]);
          }
          g.stroke();
          g.setLineDash([]);
          g.globalAlpha = 1;
        }

        // what the finger draws between stars
        const tp = trace ? trace.path : traceFade && t < traceFade.until ? traceFade.path : null;
        if (tp) {
          g.globalAlpha = trace ? 0.9 : Math.max(0, (traceFade.until - t) / 0.8) * 0.9;
          g.strokeStyle = '#ffe9b0';
          g.lineWidth = 2;
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(px[tp[0]], py[tp[0]]);
          for (let j = 1; j < tp.length; j++) g.lineTo(px[tp[j]], py[tp[j]]);
          if (trace) g.lineTo(trace.fx, trace.fy);
          g.stroke();
          for (const i of tp) {
            g.strokeStyle = '#ffe9b0';
            g.lineWidth = 1.5;
            g.beginPath();
            g.arc(px[i], py[i], pr[i] + 5, 0, TAU);
            g.stroke();
          }
          g.globalAlpha = 1;
        }

        // shooting stars and the satellite, only when stars show
        const starry = lim > 1.5;
        if (starry) {
          shootClock -= dt;
          if (shootClock <= 0 && !shoot.on) {
            spawnShoot();
            shootClock = showerNow() ? 6 + Math.random() * 14 : 20 + Math.random() * 45;
          }
          satClock -= dt;
          if (satClock <= 0 && !sat.on) {
            spawnSat();
            satClock = 150 + Math.random() * 200;
          }
        }
        if (shoot.on) {
          shoot.age += dt;
          shoot.x += shoot.vx * dt;
          shoot.y += shoot.vy * dt;
          shoot.lastX = shoot.x;
          shoot.lastY = shoot.y;
          if (shoot.age >= shoot.life || shoot.y > HOR - 10) {
            shoot.on = false;
            shoot.gone = t;
          } else {
            const u = shoot.age / shoot.life;
            const a = Math.min(1, u * 6, (1 - u) * 3);
            const sp = Math.hypot(shoot.vx, shoot.vy);
            const ux = shoot.vx / sp;
            const uy = shoot.vy / sp;
            const L = shoot.len * Math.min(1, u * 4);
            g.globalAlpha = a;
            g.fillStyle = '#fff6dc';
            g.beginPath();
            g.moveTo(shoot.x - uy * 1.4, shoot.y + ux * 1.4);
            g.lineTo(shoot.x + uy * 1.4, shoot.y - ux * 1.4);
            g.lineTo(shoot.x - ux * L, shoot.y - uy * L);
            g.closePath();
            g.fill();
            disc(g, shoot.x, shoot.y, 1.8, '#ffffff');
            g.globalAlpha = 1;
          }
        }
        if (sat.on) {
          sat.t += dt / sat.dur;
          if (sat.t >= 1 || !starry) sat.on = false;
          else {
            sat.x = lerp(sat.x0, sat.x1, sat.t);
            sat.y = lerp(sat.y0, sat.y1, sat.t) - Math.sin(sat.t * Math.PI) * 40;
            g.fillStyle = '#f4f4ee';
            g.fillRect(sat.x - 1.2, sat.y - 1.2, 2.4, 2.4);
          }
        }

        // little stars that pop up for a catch
        for (let j = pops.length - 1; j >= 0; j--) {
          const p = pops[j];
          p.age += dt;
          if (p.age > 1.2) {
            pops.splice(j, 1);
            continue;
          }
          const u = p.age / 1.2;
          g.globalAlpha = 1 - u;
          star5(g, p.x, p.y - u * 40, 9 + u * 4, '#ffd966');
          g.fillStyle = '#fff6dc';
          g.font = `600 15px ${FONT}`;
          g.textAlign = 'left';
          g.textBaseline = 'middle';
          g.fillText('+1', p.x + 14, p.y - u * 40);
          g.globalAlpha = 1;
        }

        // words
        if (note) g.drawImage(note.c, note.x, note.y, note.w, note.h);
        if (peek) drawLabel(peek.label, 512, 98, 1);
        if (card && t < card.until) {
          g.globalAlpha = Math.min(1, (card.until - t) * 3);
          g.drawImage(card.c, card.x, card.y, card.w, card.h);
          g.globalAlpha = 1;
        }
        if (tip && t < tip.until) drawLabel(tip.text, tip.x, tip.y, Math.min(1, (tip.until - t) * 3));
        if (hint && t > hint.from && t < hint.until && !note && !peek) drawLabel(hint.text, 512, 98, Math.min(1, (hint.until - t) * 2, (t - hint.from) * 2));

        ambience(dt);
        const ms = performance.now() - t0;
        perfSum += ms;
        perfN++;
        if (ms > perfMax) perfMax = ms;
      }
      function bandAt(y) {
        let c = bands.length ? bands[0][1] : '#070d24';
        for (const b of bands) {
          if (b[0] > y) break;
          c = b[1];
        }
        return c;
      }

      function drawLabel(text, x, y, alpha) {
        if (alpha <= 0 || !text) return;
        g.font = `600 13px ${FONT}`;
        const w = g.measureText(text).width + 24;
        const lx = clamp(x - w / 2, X0() + 80, X1() - 150 - w);
        g.globalAlpha = alpha;
        g.fillStyle = '#f6efdc';
        rrect(g, lx, y - 15, w, 30, 15);
        g.fill();
        g.fillStyle = '#1f2a44';
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillText(text, lx + 12, y + 0.5);
        g.globalAlpha = 1;
      }

      function ambience(dt) {
        if (!audio.hasBed() || audio.muted()) return;
        bedClock -= dt;
        if (bedClock <= 0) {
          bedClock = 1;
          const wintry = month >= 10 || month <= 2;
          audio.setBed(wintry ? 0.55 : 0.3, wintry ? 420 : 300);
        }
        const night = sunA < -8;
        if (night && month !== 5 && month !== 6) {
          owlClock -= dt;
          if (owlClock <= 0) {
            owlClock = 50 + Math.random() * 80;
            // a tawny owl far off: hoo ... hoo-hoo
            const pan = Math.random() * 1.4 - 0.7;
            audio.tone(410, { to: 380, dur: 0.5, vol: 0.022, attack: 0.06, pan });
            audio.tone(400, { to: 370, dur: 0.22, vol: 0.016, attack: 0.04, when: 1.1, pan });
            audio.tone(405, { to: 375, dur: 0.6, vol: 0.02, attack: 0.05, when: 1.4, pan });
          }
        }
        if (night && month >= 5 && month <= 7) {
          cricketClock -= dt;
          if (cricketClock <= 0) {
            cricketClock = 0.6 + Math.random() * 0.3;
            const pan = Math.sin(t * 0.1) * 0.5;
            for (let i = 0; i < 3; i++) audio.tone(4300, { dur: 0.035, vol: 0.01, when: i * 0.05, pan, attack: 0.004 });
          }
        }
        if (!night && sunA > 2 && month >= 3 && month <= 8) {
          birdClock -= dt;
          if (birdClock <= 0) {
            birdClock = 6 + Math.random() * 10;
            const b = 3000 + Math.random() * 900;
            for (let i = 0; i < 3; i++) audio.tone(b * (i % 2 ? 0.8 : 1), { to: b * (i % 2 ? 0.7 : 1.15), dur: 0.07, vol: 0.016, when: i * 0.12, pan: Math.random() - 0.5 });
          }
        }
      }

      function loop(now) {
        raf = requestAnimationFrame(loop);
        const busy = drag || trace || shoot.on || Math.abs(spin) > 0 || pops.length || (flash && t < flash.until) || t - touchedAt < 3;
        if (now - lastDraw < (busy ? FRAME_MS : CALM_MS)) return;
        const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 1 / 30;
        lastDraw = now;
        lastNow = now;
        if (built) frame(dt);
      }
      function start() {
        if (raf || !built) return;
        paint();
        makeNote();
        lastNow = 0;
        lastDraw = 0;
        raf = requestAnimationFrame(loop);
        audio.startBed();
      }
      function stop() {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        audio.stopBed();
        save();
      }

      // ----------------------------------------------------------- input --

      function toBase(e) {
        const r = el.getBoundingClientRect();
        return [(e.clientX - r.left - ox) / s, (e.clientY - r.top - oy) / s];
      }
      function nearStar(x, y, rad, only) {
        let best = -1;
        let bd = rad;
        for (let i = 0; i < N; i++) {
          if (pa[i] < 0.3 || py[i] > HOR - 2) continue;
          if (only && !only.has(i)) continue;
          const d = Math.hypot(x - px[i], y - py[i]);
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
        return best;
      }

      function onDown(e) {
        if (!built) return;
        const [x, y] = toBase(e);
        touchedAt = t;
        audio.startBed();
        if (drag) return;
        spin = 0;
        drag = { id: e.pointerId, x0: x, y0: y, x, y, moved: false, lastX: x, lastT: performance.now(), v: 0 };
        // starting on a star of a figure draws; anywhere else turns the view
        const i = y < HOR - 4 && lim > 0.5 ? nearStar(x, y, 24, traceable) : -1;
        if (i >= 0) {
          trace = { path: [i], fx: x, fy: y, start: i };
          drag.kind = 'trace';
        } else drag.kind = 'turn';
        ctx.setBusy(true);
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* fine without */
        }
      }
      function onMove(e) {
        if (!drag || e.pointerId !== drag.id) return;
        const [x, y] = toBase(e);
        touchedAt = t;
        if (Math.hypot(x - drag.x0, y - drag.y0) > 10) drag.moved = true;
        if (drag.kind === 'trace') {
          trace.fx = x;
          trace.fy = y;
          const p = trace.path;
          const i = nearStar(x, y, 22, traceable);
          if (i >= 0 && i !== p[p.length - 1]) {
            p.push(i);
            audio.tone(Math.min(1600, 620 * Math.pow(1.12, p.length)), { dur: 0.25, vol: 0.03, attack: 0.006 });
            checkTrace();
          }
          return;
        }
        if (!drag.moved) return;
        const now = performance.now();
        const dx = x - drag.x;
        head -= dx / K;
        const dtm = Math.max(1, now - drag.lastT);
        drag.v = lerp(drag.v, -dx / K / (dtm / 1000), 0.5);
        drag.lastT = now;
        drag.x = x;
        drag.y = y;
      }
      function onUp(e) {
        if (!drag || e.pointerId !== drag.id) return;
        const d = drag;
        drag = null;
        ctx.setBusy(false);
        if (d.kind === 'trace') {
          const p = trace.path;
          trace = null;
          if (p.length === 1 && !d.moved) {
            tapAt(d.x0, d.y0);
            return;
          }
          if (p.length > 1) traceFade = { path: p, until: t + 0.8 };
          return;
        }
        if (!d.moved) {
          tapAt(d.x0, d.y0);
          return;
        }
        spin = performance.now() - d.lastT < 120 ? clamp(d.v, -3, 3) : 0;
        if (!spin) {
          S.heading = Math.round((((head / RAD) % 360) + 360) % 360);
          dirty = true;
        }
      }

      function tapAt(x, y) {
        if (peek && Math.abs(y - 98) < 18 && Math.abs(x - 512) < 200) {
          endPeek();
          return;
        }
        if (note && x > note.x && x < note.x + note.w && y > note.y && y < note.y + note.h) {
          startPeek();
          return;
        }
        if (card && t < card.until) {
          const inside = x > card.x && x < card.x + card.w && y > card.y && y < card.y + card.h;
          card = null;
          if (inside) return;
        }
        // a shooting star, quick
        if ((shoot.on || t - shoot.gone < 0.4) && Math.hypot(x - shoot.lastX, y - shoot.lastY) < 70) {
          shoot.on = false;
          shoot.gone = -9;
          S.caught++;
          dirty = true;
          save();
          pops.push({ x: shoot.lastX, y: shoot.lastY, age: 0 });
          audio.hiss({ freq: 3000, to: 7000, dur: 0.25, vol: 0.02, q: 1.5 });
          audio.tone(990, { dur: 0.35, vol: 0.035 });
          audio.tone(1485, { dur: 0.5, vol: 0.025, when: 0.08 });
          paint();
          return;
        }
        if (sat.on && Math.hypot(x - sat.x, y - sat.y) < 30) {
          S.sats++;
          dirty = true;
          openCard('Satelit', ['Cijelu Zemlju obiđe', 'za otprilike sat i po.'], sat.x, sat.y);
          audio.tone(1200, { dur: 0.12, vol: 0.03, type: 'triangle' });
          audio.tone(1200, { dur: 0.12, vol: 0.02, type: 'triangle', when: 0.25 });
          return;
        }
        if (moon && moon.alt > -0.02 && project(moon.alt, moon.az) && Math.hypot(x - PX, y - PY) < 30) {
          moonCard();
          return;
        }
        const sn = sunRaDec(skyT);
        altAz(sn.ra, Math.sin(sn.dec), Math.cos(sn.dec), lstOf(skyT), tmp);
        if (!peek && tmp.alt > 0 && project(tmp.alt, tmp.az) && Math.hypot(x - PX, y - PY) < 32) {
          openCard('Sunce', ['Naša zvijezda. I druge zvijezde su sunca,', 'samo su jako, jako daleko.'], PX, PY);
          audio.tone(392, { dur: 0.7, vol: 0.03 });
          return;
        }
        const i = y < HOR && lim > 0.5 ? nearStar(x, y, 22) : -1;
        if (i >= 0) {
          starCard(i);
          return;
        }
        if (houseAt && Math.hypot(x - houseAt.x, y - houseAt.y) < Math.max(26, houseAt.r)) {
          S.light = !S.light;
          dirty = true;
          paint();
          audio.tone(1800, { dur: 0.03, vol: 0.04, type: 'square' });
          audio.hiss({ freq: 2500, dur: 0.04, vol: 0.03, q: 2 });
          return;
        }
        if (qiblaAt && Math.hypot(x - qiblaAt.x, y - qiblaAt.y) < 34) {
          const km = Math.round(QIBLA.km / 100) * 100;
          openCard('Kibla', ['Smjer Kabe u Mekki,', `udaljene oko ${thousands(km)} km.`], qiblaAt.x, qiblaAt.y - 20);
          audio.tone(587, { dur: 0.6, vol: 0.03 });
          return;
        }
        if (y > UI.fy - 4 && y < UI.fy + 36 && x > UI.fx && x < UI.fx + UI.fw) {
          listCard();
          return;
        }
      }

      function onVisibility() {
        if (document.hidden) stop();
        else start();
      }
      const offSound = typeof ctx.sound.onChange === 'function'
        ? ctx.sound.onChange((m) => {
            if (m) audio.stopBed(true);
            else if (raf) audio.startBed();
          })
        : () => {};

      el.addEventListener('pointerdown', onDown);
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onUp);
      document.addEventListener('visibilitychange', onVisibility);

      if (S.hints < 3) {
        S.hints++;
        dirty = true;
        hint = { text: 'Povuci brda da se okreneš. Spajaj zvijezde prstom i pronađi sazviježđa.', from: 1, until: 9 };
      }

      // tests only: a read-only look inside, when a test asks for it
      const T = window.__nnCalmTest;
      if (T) {
        const scr = (x, y) => ({ x: x * s + ox, y: y * s + oy });
        T.stars = {
          state: () => S,
          star: (id) => {
            const i = byId.get(id);
            return { ...scr(px[i], py[i]), visible: pa[i] > 0.3 && py[i] < HOR - 2 };
          },
          path: (fid) => {
            const F = FIGURES.find((f) => f.id === fid);
            return F.path.map((id) => {
              const i = byId.get(id);
              return { ...scr(px[i], py[i]), visible: pa[i] > 0.3 && py[i] < HOR - 2 };
            });
          },
          figures: () => FIGURES.map((F) => F.id),
          heading: (deg) => {
            if (deg != null) {
              head = deg * RAD;
              S.heading = deg;
              paint();
            }
            return Math.round((((head / RAD) % 360) + 360) % 360);
          },
          shoot: () => {
            spawnShoot();
            return scr(shoot.x, shoot.y);
          },
          shooting: () => (shoot.on ? scr(shoot.x, shoot.y) : null),
          satellite: () => {
            spawnSat();
            sat.t = 0.3;
            return scr(lerp(sat.x0, sat.x1, 0.3), lerp(sat.y0, sat.y1, 0.3) - Math.sin(0.3 * Math.PI) * 40);
          },
          moon: () => {
            const on = moon.alt > -0.02 && project(moon.alt, moon.az);
            return { ...scr(PX, PY), on, alt: moon.alt / RAD, lit: moon.lit, waxing: moon.waxing };
          },
          sun: () => sunA,
          lim: () => lim,
          note: () => (note ? note.text : null),
          notePos: () => (note ? scr(note.x + note.w / 2, note.y + note.h / 2) : null),
          peek: () => (peek ? peek.label : null),
          house: () => (houseAt ? scr(houseAt.x, houseAt.y) : null),
          qibla: () => (qiblaAt ? { ...scr(qiblaAt.x, qiblaAt.y), az: QIBLA.az / RAD, km: QIBLA.km } : null),
          counter: () => scr(UI.fx + 60, UI.fy + 16),
          card: () => (card && t < card.until ? true : null),
          repaint: () => paint(),
          perf: () => ({ avg: perfN ? perfSum / perfN : 0, max: perfMax, n: perfN }),
          resetPerf: () => {
            perfSum = 0;
            perfN = 0;
            perfMax = 0;
          },
          step: (k, dt = 1 / 30) => {
            for (let i = 0; i < k; i++) if (built) frame(dt);
          },
        };
      }

      return () => {
        stop();
        audio.dispose();
        offSound();
        el.removeEventListener('pointerdown', onDown);
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onUp);
        el.removeEventListener('pointercancel', onUp);
        document.removeEventListener('visibilitychange', onVisibility);
        ctx.setBusy(false);
        fit.dispose();
        if (T && T.stars) delete T.stars;
        built = false;
      };
    },
  });
})();

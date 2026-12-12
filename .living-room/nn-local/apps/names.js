/*
 * 99 Names (Esma-ul-husna): the Most Beautiful Names of Allah, for children
 * and their parents.
 *
 *   The 99      all the Names as eight-pointed stars in one mosaic, coloured by
 *               what they speak of (mercy, majesty, knowledge, ...). The ones
 *               the child knows are gold; this week's five are ringed.
 *   One Name    in a mihrab niche: the Name in large Arabic, how it is said,
 *               what it means, and a short line on what it means in daily
 *               life, in Bosnian (the default) or English. The speaker plays
 *               al-Husary's recitation; "I know it" turns its star gold.
 *               Swipe or use the arrows for the next Name.
 *   This week   five Names a week, hung as lanterns on a garland that lights
 *               up as each is learned; hear all five one after the other. The
 *               next five come a week later, or with a tap.
 *
 * Store (old keys still read): lang, heard {n: times}, week {group, since},
 * and learned {n: 1}.
 *
 * The list is the one in at-Tirmidhi's hadith (Sunan at-Tirmidhi 3507), as
 * printed in most Esma-ul-husna books. The Bosnian names follow the usual
 * Bosnian spelling (Er-Rahman, El-Melik, ...); the meanings and daily-life
 * lines are written for children, kept to the classical explanations.
 *
 * Recitation. No recording of the 99 Names said one by one was found with a
 * licence that allows streaming it, and a sung (nasheed) version would not
 * do. So each Name is heard as Shaykh Mahmoud Khalil al-Husary recites it in
 * the Qur'an, in his teaching recitation (al-Muallim), cut to just that word:
 *
 *   audio   everyayah.com/data/Husary_Muallim_128kbps/<sss><aaa>.mp3, the
 *           ayah-by-ayah files Quran apps have long used (no stated licence;
 *           offered free to stream, as quran.js already does).
 *   timing  where each word starts and ends in those very files: the
 *           word-by-word segments of Quran.com's API (recitation 12,
 *           api.quran.com/api/v4/recitations/12/by_ayah/<s>:<a>?fields=segments),
 *           read once when this file was written and nudged to the quietest
 *           moment nearby. Kept below; no API call at run time.
 *
 * 71 Names have such a recitation; the card names the ayah. Some are heard in
 * a form the ayah uses (ahadun, nuru, wal-akhiru, hadiyan, ...). 28 Names do
 * not occur in the Qur'an as a Name of Allah in a form that could be cut
 * cleanly; those cards say there is no recitation, and stay silent.
 *
 * Every recording is fetched only when it is asked for, one <audio> per ayah
 * kept for a while so hearing it again costs nothing, never fetched ahead,
 * never retried by itself. No internet, or the site says no: a calm note.
 *
 * Speed (the Pi): the art is drawn once as SVG and only recoloured; the 99
 * stars are one SVG; changing Name changes a few text nodes; nothing animates
 * while idle, and no transitions run on large layers.
 */
(() => {
  'use strict';

  const AUDIO = 'https://everyayah.com/data/Husary_Muallim_128kbps/';
  const STALL_MS = 12000;
  const KEEP_PLAYERS = 6;
  const WEEK_MS = 7 * 24 * 3600 * 1000;

  // [Arabic, Bosnian spelling, English spelling, Bosnian meaning, English meaning]
  const NAMES = [
    ['الرَّحْمَٰنُ', 'Er-Rahman', 'Ar-Rahman', 'Milostivi, čija milost obuhvata sve', 'The Most Gracious, whose mercy reaches everything'],
    ['الرَّحِيمُ', 'Er-Rahim', 'Ar-Rahim', 'Samilosni', 'The Most Merciful'],
    ['الْمَلِكُ', 'El-Melik', 'Al-Malik', 'Vladar', 'The King'],
    ['الْقُدُّوسُ', 'El-Kuddus', 'Al-Quddus', 'Sveti, čist od svake mahane', 'The Most Pure'],
    ['السَّلَامُ', 'Es-Selam', 'As-Salam', 'Izvor mira', 'The Source of Peace'],
    ['الْمُؤْمِنُ', "El-Mu'min", "Al-Mu'min", 'Onaj koji daje sigurnost', 'The Giver of Safety'],
    ['الْمُهَيْمِنُ', 'El-Muhejmin', 'Al-Muhaymin', 'Onaj koji nad svime bdije', 'The Watchful Guardian'],
    ['الْعَزِيزُ', 'El-Aziz', "Al-'Aziz", 'Silni', 'The Almighty'],
    ['الْجَبَّارُ', 'El-Džebbar', 'Al-Jabbar', 'Onaj koji popravlja slomljeno, čijoj se volji sve pokorava', 'The Compeller, who mends what is broken'],
    ['الْمُتَكَبِّرُ', 'El-Mutekebbir', 'Al-Mutakabbir', 'Onaj kome pripada sva veličina', 'The Supreme in Greatness'],
    ['الْخَالِقُ', 'El-Halik', 'Al-Khaliq', 'Stvoritelj', 'The Creator'],
    ['الْبَارِئُ', "El-Bari'", "Al-Bari'", 'Tvorac', 'The Maker'],
    ['الْمُصَوِّرُ', 'El-Musavvir', 'Al-Musawwir', 'Onaj koji svemu daje oblik', 'The Shaper of all things'],
    ['الْغَفَّارُ', 'El-Gaffar', 'Al-Ghaffar', 'Onaj koji mnogo prašta', 'The Ever-Forgiving'],
    ['الْقَهَّارُ', 'El-Kahhar', 'Al-Qahhar', 'Onaj koji sve savladava', 'The All-Prevailing'],
    ['الْوَهَّابُ', 'El-Vehhab', 'Al-Wahhab', 'Darovatelj', 'The Giver of Gifts'],
    ['الرَّزَّاقُ', 'Er-Rezzak', 'Ar-Razzaq', 'Opskrbitelj', 'The Provider'],
    ['الْفَتَّاحُ', 'El-Fettah', 'Al-Fattah', 'Onaj koji otvara i presuđuje', 'The Opener and Judge'],
    ['الْعَلِيمُ', 'El-Alim', "Al-'Alim", 'Sveznajući', 'The All-Knowing'],
    ['الْقَابِضُ', 'El-Kabid', 'Al-Qabid', 'Onaj koji uskraćuje', 'The Withholder'],
    ['الْبَاسِطُ', 'El-Basit', 'Al-Basit', 'Onaj koji obilno daje', 'The One who gives plenty'],
    ['الْخَافِضُ', 'El-Hafid', 'Al-Khafid', 'Onaj koji spušta', 'The One who lowers'],
    ['الرَّافِعُ', "Er-Rafi'", "Ar-Rafi'", 'Onaj koji uzdiže', 'The One who raises'],
    ['الْمُعِزُّ', "El-Mu'izz", "Al-Mu'izz", 'Onaj koji daje čast', 'The Giver of Honour'],
    ['الْمُذِلُّ', 'El-Muzill', 'Al-Mudhill', 'Onaj koji ponižava', 'The One who humbles'],
    ['السَّمِيعُ', "Es-Semi'", "As-Sami'", 'Onaj koji sve čuje', 'The All-Hearing'],
    ['الْبَصِيرُ', 'El-Basir', 'Al-Basir', 'Onaj koji sve vidi', 'The All-Seeing'],
    ['الْحَكَمُ', 'El-Hakem', 'Al-Hakam', 'Sudija', 'The Judge'],
    ['الْعَدْلُ', 'El-Adl', "Al-'Adl", 'Pravedni', 'The Just'],
    ['اللَّطِيفُ', 'El-Latif', 'Al-Latif', 'Blagi, Onaj koji zna i najsitnije', 'The Gentle, who knows the finest things'],
    ['الْخَبِيرُ', 'El-Habir', 'Al-Khabir', 'Onaj koji o svemu zna', 'The All-Aware'],
    ['الْحَلِيمُ', 'El-Halim', 'Al-Halim', 'Blagi, koji ne žuri s kaznom', 'The Forbearing'],
    ['الْعَظِيمُ', 'El-Azim', "Al-'Azim", 'Veličanstveni', 'The Magnificent'],
    ['الْغَفُورُ', 'El-Gafur', 'Al-Ghafur', 'Onaj koji prašta', 'The All-Forgiving'],
    ['الشَّكُورُ', 'Eš-Šekur', 'Ash-Shakur', 'Onaj koji nagrađuje zahvalnost', 'The Appreciative'],
    ['الْعَلِيُّ', 'El-Alijj', "Al-'Aliyy", 'Svevišnji', 'The Most High'],
    ['الْكَبِيرُ', 'El-Kebir', 'Al-Kabir', 'Veliki', 'The Most Great'],
    ['الْحَفِيظُ', 'El-Hafiz', 'Al-Hafiz', 'Čuvar', 'The Preserver'],
    ['الْمُقِيتُ', 'El-Mukit', 'Al-Muqit', 'Hranitelj', 'The Nourisher'],
    ['الْحَسِيبُ', 'El-Hasib', 'Al-Hasib', 'Onaj koji je dovoljan', 'The One who is enough'],
    ['الْجَلِيلُ', 'El-Dželil', 'Al-Jalil', 'Uzvišeni', 'The Majestic'],
    ['الْكَرِيمُ', 'El-Kerim', 'Al-Karim', 'Darežljivi, Plemeniti', 'The Generous'],
    ['الرَّقِيبُ', 'Er-Rakib', 'Ar-Raqib', 'Onaj koji nad svime motri', 'The Watchful'],
    ['الْمُجِيبُ', 'El-Mudžib', 'Al-Mujib', 'Onaj koji se odaziva dovama', 'The One who answers prayers'],
    ['الْوَاسِعُ', "El-Vasi'", "Al-Wasi'", 'Sveobuhvatni', 'The All-Embracing'],
    ['الْحَكِيمُ', 'El-Hakim', 'Al-Hakim', 'Mudri', 'The All-Wise'],
    ['الْوَدُودُ', 'El-Vedud', 'Al-Wadud', 'Onaj koji voli', 'The Loving'],
    ['الْمَجِيدُ', 'El-Medžid', 'Al-Majid', 'Slavni', 'The Glorious'],
    ['الْبَاعِثُ', "El-Ba'is", "Al-Ba'ith", 'Onaj koji će oživiti mrtve', 'The Resurrector'],
    ['الشَّهِيدُ', 'Eš-Šehid', 'Ash-Shahid', 'Svjedok svega', 'The Witness'],
    ['الْحَقُّ', 'El-Hakk', 'Al-Haqq', 'Istina', 'The Truth'],
    ['الْوَكِيلُ', 'El-Vekil', 'Al-Wakil', 'Onaj na koga se oslanjamo', 'The One we rely on'],
    ['الْقَوِيُّ', 'El-Kavijj', 'Al-Qawiyy', 'Jaki', 'The All-Strong'],
    ['الْمَتِينُ', 'El-Metin', 'Al-Matin', 'Čvrsti', 'The Firm'],
    ['الْوَلِيُّ', 'El-Velijj', 'Al-Waliyy', 'Zaštitnik i Prijatelj', 'The Protecting Friend'],
    ['الْحَمِيدُ', 'El-Hamid', 'Al-Hamid', 'Hvaljeni', 'The Praiseworthy'],
    ['الْمُحْصِي', 'El-Muhsi', 'Al-Muhsi', 'Onaj koji sve zna na broj', 'The One who counts all things'],
    ['الْمُبْدِئُ', "El-Mubdi'", "Al-Mubdi'", 'Onaj koji prvi put stvara', 'The Originator'],
    ['الْمُعِيدُ', "El-Mu'id", "Al-Mu'id", 'Onaj koji ponovo stvara', 'The Restorer'],
    ['الْمُحْيِي', 'El-Muhji', 'Al-Muhyi', 'Onaj koji daje život', 'The Giver of Life'],
    ['الْمُمِيتُ', 'El-Mumit', 'Al-Mumit', 'Onaj koji daje smrt', 'The Taker of Life'],
    ['الْحَيُّ', 'El-Hajj', 'Al-Hayy', 'Živi', 'The Ever-Living'],
    ['الْقَيُّومُ', 'El-Kajjum', 'Al-Qayyum', 'Onaj koji sve održava', 'The Sustainer of all'],
    ['الْوَاجِدُ', 'El-Vadžid', 'Al-Wajid', 'Onaj kome ništa ne nedostaje', 'The One who lacks nothing'],
    ['الْمَاجِدُ', 'El-Madžid', 'Al-Majid', 'Plemeniti', 'The Noble'],
    ['الْوَاحِدُ', 'El-Vahid', 'Al-Wahid', 'Jedini', 'The One'],
    ['الْأَحَدُ', 'El-Ehad', 'Al-Ahad', 'Jedan', 'The Only One'],
    ['الصَّمَدُ', 'Es-Samed', 'As-Samad', 'Onaj kome se svi obraćaju', 'The One everyone turns to'],
    ['الْقَادِرُ', 'El-Kadir', 'Al-Qadir', 'Svemoćni', 'The All-Capable'],
    ['الْمُقْتَدِرُ', 'El-Muktedir', 'Al-Muqtadir', 'Onaj koji sve može', 'The All-Powerful'],
    ['الْمُقَدِّمُ', 'El-Mukaddim', 'Al-Muqaddim', 'Onaj koji primiče', 'The One who brings forward'],
    ['الْمُؤَخِّرُ', 'El-Muahhir', "Al-Mu'akhkhir", 'Onaj koji odmiče', 'The One who puts back'],
    ['الْأَوَّلُ', 'El-Evvel', 'Al-Awwal', 'Prvi', 'The First'],
    ['الْآخِرُ', 'El-Ahir', 'Al-Akhir', 'Posljednji', 'The Last'],
    ['الظَّاهِرُ', 'Ez-Zahir', 'Az-Zahir', 'Očiti', 'The Manifest'],
    ['الْبَاطِنُ', 'El-Batin', 'Al-Batin', 'Skriveni', 'The Hidden'],
    ['الْوَالِي', 'El-Vali', 'Al-Wali', 'Upravitelj', 'The Governor'],
    ['الْمُتَعَالِي', "El-Mute'ali", "Al-Muta'ali", 'Uzvišeni', 'The Most Exalted'],
    ['الْبَرُّ', 'El-Berr', 'Al-Barr', 'Dobročinitelj', 'The Source of Goodness'],
    ['التَّوَّابُ', 'Et-Tevvab', 'At-Tawwab', 'Onaj koji prima pokajanje', 'The Accepter of Repentance'],
    ['الْمُنْتَقِمُ', 'El-Muntekim', 'Al-Muntaqim', 'Onaj koji kažnjava one koji čine zlo', 'The One who punishes wrongdoing'],
    ['الْعَفُوُّ', 'El-Afuvv', "Al-'Afuww", 'Onaj koji briše grijehe', 'The Pardoner'],
    ['الرَّءُوفُ', 'Er-Rauf', "Ar-Ra'uf", 'Dobri, pun samilosti', 'The Most Kind'],
    ['مَالِكُ الْمُلْكِ', 'Malikul-mulk', 'Malik al-Mulk', 'Vladar svega', 'Owner of all Sovereignty'],
    ['ذُو الْجَلَالِ وَالْإِكْرَامِ', 'Zul-dželali vel-ikram', 'Dhul-Jalali wal-Ikram', 'Pun veličanstva i plemenitosti', 'Lord of Majesty and Generosity'],
    ['الْمُقْسِطُ', 'El-Muksit', 'Al-Muqsit', 'Pravedni', 'The Equitable'],
    ['الْجَامِعُ', "El-Džami'", "Al-Jami'", 'Onaj koji sabira', 'The Gatherer'],
    ['الْغَنِيُّ', 'El-Ganijj', 'Al-Ghaniyy', 'Neovisni, kome ništa ne treba', 'The Self-Sufficient'],
    ['الْمُغْنِي', 'El-Mugni', 'Al-Mughni', 'Onaj koji daje bogatstvo', 'The Enricher'],
    ['الْمَانِعُ', "El-Mani'", "Al-Mani'", 'Onaj koji sprječava i brani', 'The Preventer, who shields'],
    ['الضَّارُّ', 'Ed-Darr', 'Ad-Darr', 'Onaj bez čije volje ništa ne može nauditi', 'The One without whose will nothing can harm'],
    ['النَّافِعُ', "En-Nafi'", "An-Nafi'", 'Onaj koji daje korist', 'The Giver of Benefit'],
    ['النُّورُ', 'En-Nur', 'An-Nur', 'Svjetlo', 'The Light'],
    ['الْهَادِي', 'El-Hadi', 'Al-Hadi', 'Onaj koji upućuje na pravi put', 'The Guide'],
    ['الْبَدِيعُ', "El-Bedi'", "Al-Badi'", 'Onaj koji stvara bez uzora', 'The Wonderful Originator'],
    ['الْبَاقِي', 'El-Baki', 'Al-Baqi', 'Vječni', 'The Everlasting'],
    ['الْوَارِثُ', 'El-Varis', 'Al-Warith', 'Nasljednik svega', 'The Inheritor of all'],
    ['الرَّشِيدُ', 'Er-Rešid', 'Ar-Rashid', 'Onaj koji upućuje na pravo', 'The Guide to what is right'],
    ['الصَّبُورُ', 'Es-Sabur', 'As-Sabur', 'Strpljivi', 'The Most Patient'],
  ].map(([ar, bs, en, mbs, men], i) => ({ n: i + 1, ar, tr: { bs, en }, mean: { bs: mbs, en: men } }));

  // What each Name can mean in a child's day. [Bosnian, English]
  const DAILY = [
    ['Njegova milost je u svemu: u suncu, u kiši i u ljubavi tvoje mame.', "His mercy is in everything: the sun, the rain and your mother's love."],
    ['Budi milostiv prema drugima, i Allah će biti milostiv prema tebi.', 'Be merciful to others, and Allah will be merciful to you.'],
    ['Sve što imamo pripada Allahu; mi to samo čuvamo.', 'All that we have belongs to Allah; we only look after it.'],
    ['Allah je čist od svake mahane. Čuvaj i ti čistim srce i riječi.', 'Allah is free of every fault. Keep your heart and your words clean too.'],
    ["Kad kažeš 'Esselamu alejkum', želiš drugome mir od Allaha.", "When you say 'As-salamu alaykum', you wish someone peace from Allah."],
    ['Kad se bojiš, sjeti se da sigurnost daje Allah.', 'When you are afraid, remember that safety comes from Allah.'],
    ['Allah bdije nad svime, i danju i noću.', 'Allah watches over everything, by day and by night.'],
    ['Niko ne može nadvladati Allaha; s Njim smo jaki.', 'No one can overcome Allah; with Him we are strong.'],
    ['Kad je srce tužno ili se nešto slomi, Allah može popraviti.', 'When your heart is sad or something breaks, Allah can mend it.'],
    ['Sva veličina pripada Allahu, zato se ne uzdižemo nad drugima.', 'All greatness belongs to Allah, so we do not put ourselves above others.'],
    ['Pogledaj cvijet, pticu ili sebe u ogledalu: sve je to Allah stvorio.', 'Look at a flower, a bird, or yourself in the mirror: Allah made it all.'],
    ['Allah je sve stvorio skladno, bez ijedne greške.', 'Allah made everything well, without a single flaw.'],
    ['Nijedna dva lista ni dva lica nisu ista; svakom je Allah dao oblik.', 'No two leaves or two faces are the same; Allah gave each its shape.'],
    ["Kad pogriješiš, reci 'Estagfirullah'; Allah mnogo prašta.", "When you do wrong, say 'Astaghfirullah'; Allah forgives again and again."],
    ['Allah savladava svaku nevolju; Njemu se obraćamo kad je teško.', 'Allah prevails over every hardship; we turn to Him when things are hard.'],
    ['Svaki dar koji imaš, od očiju do prijatelja, poklon je od Allaha.', 'Every gift you have, from your eyes to your friends, is from Allah.'],
    ["Prije jela reci 'Bismillah': hranu nam daje Allah.", "Say 'Bismillah' before you eat: it is Allah who gives us food."],
    ['Kad ti je nešto teško, zamoli Allaha da ti otvori put.', 'When something is hard, ask Allah to open the way for you.'],
    ['Allah zna sve, i ono što misliš a ne kažeš.', 'Allah knows everything, even what you think and do not say.'],
    ['Kad nešto nemamo, strpimo se; Allah zna zašto.', 'When we do not have something, we are patient; Allah knows why.'],
    ['Kad Allah da obilno, podijeli i s drugima.', 'When Allah gives plenty, share it with others.'],
    ['Ko se uzoholi, Allah ga spusti; zato budi skroman.', 'Allah brings the proud down, so stay humble.'],
    ['Allah uzdiže onoga ko je skroman i dobar.', 'Allah raises up those who are humble and good.'],
    ['Prava čast je od Allaha, a dolazi uz lijepo ponašanje.', 'True honour comes from Allah, and it comes with good manners.'],
    ['Allah može poniziti silnike; zato ti nikoga ne ponižavaj.', 'Allah can bring the arrogant low, so never put anyone down.'],
    ['Allah čuje svaku tvoju dovu, i onu šapatom.', 'Allah hears every dua you make, even a whisper.'],
    ['Allah vidi svako tvoje dobro djelo, i kad ga niko drugi ne vidi.', 'Allah sees every good deed you do, even when no one else does.'],
    ['Allah je najbolji sudija; On zna ko je u pravu.', 'Allah is the best judge; He knows who is right.'],
    ['Allah nikome ne čini nepravdu; budi i ti pravedan u igri i dijeljenju.', 'Allah is never unfair to anyone; be fair too when you play and share.'],
    ['Allah je blag i zna i najsitnije stvari, i tvoje male brige.', 'Allah is gentle and knows the smallest things, even your little worries.'],
    ['Allah zna šta se krije u svakom srcu.', 'Allah knows what is hidden in every heart.'],
    ['Allah ne žuri s kaznom; daje nam vremena da budemo bolji.', 'Allah is not quick to punish; He gives us time to do better.'],
    ['Pogledaj nebo noću: Allah je veći od svega toga.', 'Look at the sky at night: Allah is greater than all of it.'],
    ['Allah prašta onome ko se iskreno pokaje; praštaj i ti drugima.', 'Allah forgives whoever sincerely turns back; forgive others too.'],
    ['Allah nagrađuje i najmanje dobro djelo, i osmijeh.', 'Allah rewards even the smallest good deed, even a smile.'],
    ["Na sedždi kažemo 'Subhane rabbijel-a'la': Slavljen je moj Gospodar, Svevišnji.", "In sujud we say 'Subhana rabbiyal-a'la': Glory to my Lord, the Most High."],
    ["U namazu kažemo 'Allahu ekber': Allah je najveći.", "In prayer we say 'Allahu akbar': Allah is the Greatest."],
    ['Prije spavanja zamoli Allaha da te čuva.', 'Before you sleep, ask Allah to keep you safe.'],
    ['Allah daje hranu i snagu svakom stvorenju, od mrava do slona.', 'Allah gives food and strength to every creature, from the ant to the elephant.'],
    ["Allah nam je dovoljan; kad se brineš, reci 'Hasbunallah'.", "Allah is enough for us; when you worry, say 'Hasbunallah'."],
    ['Allah je uzvišen; Njegovo ime izgovaramo s poštovanjem.', 'Allah is majestic; we say His name with respect.'],
    ['Allah daje i kad Ga ne molimo; budi i ti darežljiv.', 'Allah gives even when we do not ask; be generous too.'],
    ['Allah vidi šta radimo, i kad smo sami.', 'Allah sees what we do, even when we are alone.'],
    ['Kad proučiš dovu, Allah se odaziva na najbolji način.', 'When you make dua, Allah answers in the best way.'],
    ['Allahova milost i znanje šire su od neba i Zemlje.', "Allah's mercy and knowledge are wider than the heavens and the earth."],
    ['Allah sve čini s razlogom, i kad mi to ne razumijemo.', 'Allah does everything for a reason, even when we do not understand.'],
    ['Allah voli one koji čine dobro; budi dobar i voli druge.', 'Allah loves those who do good; be good and love others.'],
    ["Allah je slavan; slavimo Ga govoreći 'Subhanallah'.", "Allah is glorious; we glorify Him by saying 'Subhanallah'."],
    ['Allah će jednog dana ponovo oživjeti sve ljude.', 'One day Allah will bring all people back to life.'],
    ['Allah je svjedok svemu što radimo i govorimo.', 'Allah witnesses all that we do and say.'],
    ['Allah je Istina; zato i mi govorimo istinu.', 'Allah is the Truth, so we tell the truth too.'],
    ["Kad nešto počinješ, osloni se na Allaha: 'Tevekkeltu 'alallah'.", "When you begin something, rely on Allah: 'Tawakkaltu 'alallah'."],
    ['Allah je najjači; od Njega tražimo snagu kad smo slabi.', 'Allah is the strongest; we ask Him for strength when we are weak.'],
    ['Allahova snaga se nikad ne umara i nikad ne prestaje.', "Allah's strength never tires and never ends."],
    ['Allah je prijatelj vjernika; nikad nisi sam.', 'Allah is the friend of the believers; you are never alone.'],
    ["Za svako dobro reci 'Elhamdulillah'.", "For every good thing, say 'Alhamdulillah'."],
    ['Allah zna broj svih kapi kiše i svih zvijezda.', 'Allah knows the number of every raindrop and every star.'],
    ['Allah je stvorio svijet prvi put, ni iz čega.', 'Allah made the world the first time, from nothing.'],
    ['Kao što je Allah stvorio prvi put, tako će stvoriti i ponovo.', 'As Allah created the first time, He will create again.'],
    ['Pogledaj kako proljeće oživi drveće: život daje Allah.', 'See how spring brings the trees back to life: Allah gives life.'],
    ['Sve što živi jednog dana umre, a Allah ostaje.', 'Everything that lives will one day die, and Allah remains.'],
    ['Allah je Živi: nikad ne spava i nikad ne umire.', 'Allah is the Ever-Living: He never sleeps and never dies.'],
    ['Allah održava nebo, Zemlju i svako srce, u svakom trenutku.', 'Allah keeps the skies, the earth and every heart going, every moment.'],
    ['Allahu ništa ne nedostaje; od Njega tražimo sve što trebamo.', 'Allah lacks nothing; we ask Him for all that we need.'],
    ['Allah je plemenit i darežljiv bez kraja.', 'Allah is noble and generous without end.'],
    ['Postoji samo jedan Allah i nema boga osim Njega.', 'There is only one Allah, and no god but Him.'],
    ["'Kul huvallahu ehad': Reci, On je Allah, Jedan.", "'Qul huwa Allahu ahad': Say, He is Allah, the One."],
    ['Svako treba Allaha, a Allah ne treba nikoga.', 'Everyone needs Allah, and Allah needs no one.'],
    ['Allah može sve što hoće; ništa Mu nije teško.', 'Allah can do all that He wills; nothing is hard for Him.'],
    ['Kad nešto izgleda nemoguće, sjeti se da Allah sve može.', 'When something seems impossible, remember that Allah can do all things.'],
    ['Allah odlučuje šta dolazi prije; svemu je određeno vrijeme.', 'Allah decides what comes first; everything has its time.'],
    ['Kad nešto kasni, strpi se; Allah zna najbolje vrijeme.', 'When something is late, be patient; Allah knows the best time.'],
    ['Allah je bio prije svega što postoji.', 'Allah was before everything that exists.'],
    ['Kad sve prođe, Allah ostaje.', 'When all things pass, Allah remains.'],
    ['Allahovi znakovi su svuda oko nas, u svakom stvorenju.', "Allah's signs are all around us, in every creature."],
    ['Allaha ne vidimo očima, a On nam je bliži nego što mislimo.', 'We do not see Allah with our eyes, yet He is nearer than we think.'],
    ['Allah upravlja svime, od zvijezda do mrava.', 'Allah runs all things, from the stars to the ants.'],
    ['Allah je iznad svega što možemo zamisliti.', 'Allah is above all that we can imagine.'],
    ['Svako dobro je od Allaha; čini i ti dobro roditeljima i drugima.', 'All goodness comes from Allah; do good to your parents and to others.'],
    ['Kad pogriješiš, vrati se Allahu; On prima pokajanje.', 'When you make a mistake, turn back to Allah; He accepts repentance.'],
    ['Allah vidi svaku nepravdu, i ništa neće ostati bez obračuna.', 'Allah sees every wrong, and nothing will go without account.'],
    ['Allah briše grijehe kao da ih nije ni bilo; oprosti i ti drugima.', 'Allah wipes sins away as if they never were; forgive others too.'],
    ['Allah je prema Svojim robovima nježniji od majke prema djetetu.', 'Allah is kinder to His servants than a mother to her child.'],
    ['Allah daje vlast kome hoće i uzima je od koga hoće.', 'Allah gives rule to whom He wills and takes it from whom He wills.'],
    ['Allah je pun veličanstva i dobrote; samo On vječno ostaje.', 'Allah is full of majesty and generosity; He alone remains forever.'],
    ['Allah je pravedan prema svakome; dijeli i ti pošteno.', 'Allah is just to everyone; share fairly too.'],
    ['Allah će sabrati sve ljude na Sudnjem danu.', 'Allah will gather all people on the Day of Judgement.'],
    ['Allahu ne trebaju naša djela; mi trebamo Njega.', 'Allah does not need our deeds; we need Him.'],
    ['Bogatstvo daje Allah, a pravo bogatstvo je zadovoljno srce.', 'Wealth comes from Allah, and true wealth is a content heart.'],
    ['Allah nas čuva od mnogih zala za koja i ne znamo.', 'Allah protects us from many harms we never even know of.'],
    ['Ništa nam ne može nauditi bez Allahove volje; Njemu se utječemo.', "Nothing can harm us without Allah's will; we seek His protection."],
    ['Svaka korist, i hrana i lijek, dolazi od Allaha.', 'Every benefit, food and medicine alike, comes from Allah.'],
    ['Allah je svjetlo nebesa i Zemlje; On obasjava srca.', 'Allah is the Light of the heavens and the earth; He lights up hearts.'],
    ["U svakom namazu molimo: 'Uputi nas na pravi put'.", "In every prayer we ask: 'Guide us to the straight path'."],
    ['Allah je stvorio nebesa i Zemlju bez ikakvog uzora.', 'Allah made the heavens and the earth with no model to copy.'],
    ['Sve prolazi, a Allah vječno ostaje.', 'Everything passes, and Allah remains forever.'],
    ['Sve što imamo na kraju se vraća Allahu.', 'All that we have returns to Allah in the end.'],
    ['Kad ne znaš šta da odabereš, zamoli Allaha da te uputi.', 'When you do not know what to choose, ask Allah to guide you.'],
    ['Allah je strpljiv s nama; budi i ti strpljiv s drugima.', 'Allah is patient with us; be patient with others too.'],
  ];

  // The Names gathered by what they speak of, each with its own colours:
  // bg the room, ac the band and the words, sp the spandrels.
  const GROUPS = {
    mercy: { bs: 'Milost', en: 'Mercy', bg: '#164843', ac: '#1e6b60', sp: '#23594f', n: [1, 2, 14, 32, 34, 35, 47, 79, 80, 82, 83] },
    majesty: { bs: 'Veličina i moć', en: 'Majesty and might', bg: '#212a5a', ac: '#34418a', sp: '#2b3672', n: [3, 8, 9, 10, 15, 33, 36, 37, 41, 48, 53, 54, 69, 70, 78, 84, 85] },
    knowledge: { bs: 'Znanje i mudrost', en: 'Knowledge and wisdom', bg: '#44264a', ac: '#7a4c7c', sp: '#5a3560', n: [19, 26, 27, 30, 31, 43, 46, 50, 57] },
    creation: { bs: 'Stvaranje i život', en: 'Creation and life', bg: '#1f472c', ac: '#2f7553', sp: '#295e3c', n: [11, 12, 13, 49, 58, 59, 60, 61, 62, 63, 95] },
    provision: { bs: 'Opskrba i dar', en: 'Provision and gifts', bg: '#5e2620', ac: '#a8442f', sp: '#7a3428', n: [16, 17, 18, 21, 39, 42, 45, 64, 65, 88, 89, 92] },
    oneness: { bs: 'Jedan i Vječni', en: 'The One, the Everlasting', bg: '#15304b', ac: '#2f6fa0', sp: '#1f4366', n: [4, 5, 51, 66, 67, 68, 73, 74, 75, 76, 93, 96, 97] },
    guidance: { bs: 'Uputa i zaštita', en: 'Guidance and care', bg: '#523510', ac: '#9a6418', sp: '#6b4716', n: [6, 7, 38, 40, 44, 52, 55, 56, 77, 90, 94, 98, 99] },
    justice: { bs: 'Pravda', en: 'Justice', bg: '#2a3644', ac: '#4c6378', sp: '#36475a', n: [20, 22, 23, 24, 25, 28, 29, 71, 72, 81, 86, 87, 91] },
  };
  const GROUP_OF = [];
  Object.values(GROUPS).forEach((g) => g.n.forEach((n) => (GROUP_OF[n] = g)));

  // Name number: [surah, ayah, from ms, to ms] in al-Husary's Muallim file.
  const RECITED = {
    1: [59, 22, 21420, 23040], 2: [59, 22, 23040, 24480], 3: [59, 23, 7490, 8620], 4: [59, 23, 8620, 10360], 5: [59, 23, 10160, 11770],
    6: [59, 23, 11770, 13380], 7: [59, 23, 19720, 21290], 8: [59, 23, 21290, 22650], 9: [59, 23, 22650, 24390], 10: [59, 23, 24390, 26430],
    11: [59, 24, 1970, 3350], 12: [59, 24, 3350, 4770], 13: [59, 24, 4770, 6520], 14: [38, 66, 6000, 7610], 15: [13, 16, 84820, 87060],
    16: [3, 8, 15390, 17080], 17: [51, 58, 3020, 4730], 18: [34, 26, 10800, 12720], 19: [34, 26, 12720, 14080], 26: [2, 127, 22310, 23780],
    27: [42, 11, 41930, 43580], 28: [6, 114, 4410, 5460], 30: [6, 103, 9090, 10770], 31: [6, 103, 10770, 12320], 32: [2, 225, 26070, 27320],
    33: [2, 255, 107410, 108890], 34: [10, 107, 45200, 46870], 35: [35, 30, 17430, 18960], 36: [2, 255, 106190, 107410], 37: [13, 9, 3390, 4670],
    38: [11, 57, 37220, 38620], 39: [4, 85, 37180, 38220], 40: [33, 39, 21930, 23480], 42: [82, 6, 8710, 10300], 43: [5, 117, 42670, 44150],
    44: [11, 61, 51490, 52660], 45: [2, 115, 21910, 23270], 46: [59, 24, 29680, 31350], 47: [85, 14, 2740, 4380], 48: [85, 15, 1790, 3440],
    50: [22, 17, 44230, 45590], 51: [20, 114, 4460, 6180], 52: [3, 173, 32670, 34400], 53: [42, 19, 17290, 18750], 54: [51, 58, 6300, 7720],
    55: [42, 28, 18630, 20130], 56: [42, 28, 20130, 21720], 60: [30, 50, 18840, 19990], 62: [2, 255, 10350, 11690], 63: [2, 255, 11690, 13620],
    66: [13, 16, 83360, 84820], 67: [112, 1, 2500, 3270], 68: [112, 2, 1650, 2910], 69: [6, 65, 1200, 2640], 70: [54, 55, 5360, 6460],
    73: [57, 3, 900, 1760], 74: [57, 3, 1760, 3020], 75: [57, 3, 3020, 4360], 76: [57, 3, 4320, 6070], 78: [13, 9, 4670, 6240],
    79: [52, 28, 14040, 14930], 80: [2, 37, 18430, 19960], 82: [4, 43, 107340, 108980], 83: [2, 207, 18410, 20550], 84: [3, 26, 2690, 5180],
    85: [55, 27, 3840, 7560], 87: [3, 9, 3990, 5120], 88: [35, 15, 19930, 21210], 93: [24, 35, 900, 1840], 94: [25, 31, 15210, 16460],
    95: [2, 117, 90, 1260],
  };

  // The surahs those ayat are in, for the card's reference line.
  const SURAH = {
    2: 'al-Baqara', 3: "Alu 'Imran", 4: "an-Nisa'", 5: "al-Ma'ida", 6: "al-An'am", 10: 'Yunus', 11: 'Hud', 13: "ar-Ra'd", 20: 'Ta-Ha',
    22: 'al-Hajj', 24: 'an-Nur', 25: 'al-Furqan', 30: 'ar-Rum', 33: 'al-Ahzab', 34: "Saba'", 35: 'Fatir', 38: 'Sad', 42: 'ash-Shura',
    51: 'adh-Dhariyat', 52: 'at-Tur', 54: 'al-Qamar', 55: 'ar-Rahman', 57: 'al-Hadid', 59: 'al-Hashr', 82: 'al-Infitar', 85: 'al-Buruj',
    112: 'al-Ikhlas',
  };

  // Words around the Names, in both languages.
  const T = {
    title: { bs: 'Esma-ul-husna', en: 'Esma-ul-husna' },
    sub: { bs: '99 lijepih Allahovih imena', en: 'The 99 Most Beautiful Names of Allah' },
    learned: { bs: 'Naučeno', en: 'Learned' },
    all99: { bs: 'Svih 99 imena', en: 'All 99 Names' },
    thisWeek: { bs: 'Ova sedmica', en: 'This week' },
    names: { bs: 'Imena', en: 'Names' },
    goWeek: { bs: 'Učimo ovu sedmicu', en: "Learn this week's five" },
    legendGold: { bs: 'naučeno', en: 'learned' },
    legendRing: { bs: 'ova sedmica', en: 'this week' },
    legendSeen: { bs: 'otvoreno', en: 'opened' },
    know: { bs: 'Znam ga', en: 'I know it' },
    knowOn: { bs: 'Naučeno', en: 'Learned' },
    noRec: { bs: 'Ovo Ime ovdje nema učenja', en: 'There is no recitation of this Name here' },
    recBy: { bs: "uči hafiz el-Husari · Kur'an", en: "recited by al-Husary · Qur'an" },
    weekSub: { bs: 'Naučeno {k} od {n}. Otvori Ime, poslušaj ga i dodirni „Znam ga“.', en: '{k} of {n} learned. Open a Name, listen, then tap "I know it".' },
    weekDone: { bs: 'Mašallah! Svih pet naučeno.', en: 'Masha Allah! All five learned.' },
    prevFive: { bs: 'Prethodnih pet', en: 'Previous five' },
    nextFive: { bs: 'Sljedećih pet', en: 'Next five' },
    hearAll: { bs: 'Čuj svih pet', en: 'Hear all five' },
    stop: { bs: 'Stani', en: 'Stop' },
    muted: { bs: 'Zvuk je isključen (gore desno)', en: 'The sound is off (top right)' },
    failed: { bs: 'Učenje se sada ne može pustiti. Pokušaj malo kasnije.', en: "The recitation couldn't play just now. Try again in a little while." },
    offline: { bs: 'Za učenje treba internet', en: 'The recitation needs the internet' },
  };

  const INK = '#291e13';
  const MUTED = '#6c5a45';
  const CREAM = '#fbf3e2';
  const GOLD = '#e7b552';
  const GOLD_DEEP = '#a9792a';
  // The 99 and the week: one deep, calm palette.
  const ROOM = '#0f2b29';
  const TEAL = '#1f5c55';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad3 = (n) => String(n).padStart(3, '0');
  const f1 = (v) => (Math.round(v * 10) / 10).toString();

  // ------------------------------------------------------- the art --
  // Drawn once into strings (and cached across mounts); colours come from
  // CSS variables on the element that holds them.

  function starPath(cx, cy, R, r, points = 8, turn = 0) {
    let d = '';
    for (let i = 0; i < points * 2; i++) {
      const rad = i % 2 ? r : R;
      const a = -Math.PI / 2 + turn + (i * Math.PI) / points;
      d += `${i ? 'L' : 'M'}${f1(cx + rad * Math.cos(a))},${f1(cy + rad * Math.sin(a))}`;
    }
    return `${d}Z`;
  }
  const star8 = (cx, cy, R) => starPath(cx, cy, R, R * 0.7654);
  const cubic = (p0, p1, p2, p3, t) => {
    const u = 1 - t;
    return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
  };

  /** A pointed (Ottoman) arch from the spring line up to the apex and down. */
  function archGeom(L, R, apex, spring, bottom) {
    const cx = (L + R) / 2;
    const k = spring - apex;
    const left = [L, spring, L, spring - k * 0.56, cx - (cx - L) * 0.46, apex + k * 0.1, cx, apex];
    const right = [cx, apex, cx + (R - cx) * 0.46, apex + k * 0.1, R, spring - k * 0.56, R, spring];
    const d =
      `M${f1(L)} ${f1(bottom)}V${f1(spring)}C${left.slice(2).map(f1).join(' ')}` +
      `C${right.slice(2).map(f1).join(' ')}V${f1(bottom)}Z`;
    return { d, left, right };
  }
  function alongArch(g, step) {
    const pts = [];
    [g.left, g.right].forEach((b) => {
      for (let t = 0; t <= 1.0001; t += step) pts.push([cubic(b[0], b[2], b[4], b[6], t), cubic(b[1], b[3], b[5], b[7], t)]);
    });
    return pts;
  }

  /**
   * A mihrab niche w x h: a gold frame, a girih band of eight-pointed stars,
   * spandrels with rosettes, and a cream pointed arch. Classes take colours:
   * k-fr gold, k-ac band, k-sp spandrel, k-in the niche.
   */
  function niche(w, h, { band = true, r = 18 } = {}) {
    let s = `<svg class="art" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">`;
    s += `<rect class="k-fr" width="${w}" height="${h}" rx="${r}"/>`;
    const b1 = 7;
    const bw = band ? 26 : 0;
    const p = b1 + bw + (band ? 4 : 0);
    if (band) {
      s += `<rect class="k-ac" x="${b1}" y="${b1}" width="${w - 2 * b1}" height="${h - 2 * b1}" rx="${r - 4}"/>`;
      // the girih band: stars with small diamonds between, round all four sides
      const c = b1 + bw / 2;
      const stars = [];
      const n1 = Math.max(2, Math.round((w - 2 * c) / 30));
      const n2 = Math.max(2, Math.round((h - 2 * c) / 30));
      for (let i = 0; i <= n1; i++) {
        const x = c + ((w - 2 * c) * i) / n1;
        stars.push([x, c], [x, h - c]);
      }
      for (let i = 1; i < n2; i++) {
        const y = c + ((h - 2 * c) * i) / n2;
        stars.push([c, y], [w - c, y]);
      }
      s += `<path class="k-fr" d="${stars.map(([x, y]) => star8(x, y, 8.5)).join('')}"/>`;
      s += `<path class="k-ac" d="${stars.map(([x, y]) => star8(x, y, 3.6)).join('')}"/>`;
      const dia = [];
      for (let i = 0; i < n1; i++) {
        const x = c + ((w - 2 * c) * (i + 0.5)) / n1;
        dia.push([x, c], [x, h - c]);
      }
      for (let i = 0; i < n2; i++) {
        const y = c + ((h - 2 * c) * (i + 0.5)) / n2;
        dia.push([c, y], [w - c, y]);
      }
      s += `<path class="k-fr" d="${dia.map(([x, y]) => `M${f1(x)} ${f1(y - 3.5)}L${f1(x + 3.5)} ${f1(y)}L${f1(x)} ${f1(y + 3.5)}L${f1(x - 3.5)} ${f1(y)}Z`).join('')}"/>`;
    }
    s += `<rect class="k-sp" x="${p}" y="${p}" width="${w - 2 * p}" height="${h - 2 * p}" rx="${band ? 6 : r - 6}"/>`;
    const L = p + 18;
    const R = w - p - 18;
    const apex = p + 16;
    const spring = apex + (R - L) * 0.52;
    // rosettes in the spandrels
    const rr = Math.min(R - L, spring - p) * 0.11;
    if (rr > 9) {
      [
        [p + rr + 10, p + rr + 10],
        [w - p - rr - 10, p + rr + 10],
      ].forEach(([x, y]) => {
        s += `<path class="k-fr" d="${star8(x, y, rr)}"/><circle class="k-sp" cx="${x}" cy="${y}" r="${f1(rr * 0.5)}"/><path class="k-fr" d="${star8(x, y, rr * 0.34)}"/>`;
      });
    }
    const outer = archGeom(L, R, apex, spring, h - p);
    s += `<path class="k-fr" d="${outer.d}"/>`;
    const inner = archGeom(L + 7, R - 7, apex + 9, spring + 1, h - p);
    s += `<path class="k-in" d="${inner.d}"/>`;
    // a string of small beads just inside the arch
    const ring = archGeom(L + 17, R - 17, apex + 22, spring + 3, h - p);
    const beads = alongArch(ring, 1 / Math.max(6, Math.round((R - L) / 26))).slice(1, -1);
    s += `<path class="k-bead" d="${beads.map(([x, y]) => `M${f1(x - 2.6)} ${f1(y)}a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0Z`).join('')}"/>`;
    return `${s}</svg>`;
  }

  // An Ottoman lantern on its cord, for the week's garland. Lit when the Name is learned.
  function lantern(x, y, k) {
    return (
      `<g class="lt" data-k="${k}" transform="translate(${f1(x)} ${f1(y)})">` +
      '<rect x="-1" y="0" width="2" height="16" class="cord"/>' +
      '<path class="cap" d="M-9 22L0 14L9 22Z"/>' +
      '<path class="body" d="M-12 24H12L16 38L12 54H-12L-16 38Z"/>' +
      '<path class="win" d="M-5 28H5L7 38L5 50H-5L-7 38Z"/>' +
      '<path class="cap" d="M-8 56H8L0 66Z"/>' +
      '<circle class="cap" cx="0" cy="69" r="2.6"/></g>'
    );
  }
  function garland(w, hooks) {
    let d = `M0 6`;
    let prev = 0;
    hooks.forEach((x) => {
      d += `Q${f1((prev + x) / 2)} 34 ${f1(x)} 16`;
      prev = x;
    });
    d += `Q${f1((prev + w) / 2)} 34 ${w} 6`;
    let s = `<svg class="garland" viewBox="0 0 ${w} 100" width="${w}" height="100" aria-hidden="true"><path class="string" d="${d}"/>`;
    hooks.forEach((x, k) => {
      s += lantern(x, 16, k);
    });
    return `${s}</svg>`;
  }

  // The room behind everything: a quiet girih lattice, one tile repeated.
  const TILE = (() => {
    const t = 96;
    const sp = star8(t / 2, t / 2, 30);
    const lines = `M0 ${t / 2}H${t / 2 - 30}M${t / 2 + 30} ${t / 2}H${t}M${t / 2} 0V${t / 2 - 30}M${t / 2} ${t / 2 + 30}V${t}`;
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${t}" height="${t}" viewBox="0 0 ${t} ${t}">` +
      `<g fill="none" stroke="#fff" stroke-opacity=".035" stroke-width="1.6"><path d="${sp}"/><path d="${star8(t / 2, t / 2, 14)}"/><path d="${lines}"/>` +
      `<path d="${star8(0, 0, 12)}${star8(t, 0, 12)}${star8(0, t, 12)}${star8(t, t, 12)}"/></g></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  })();

  // Each piece is drawn the first time it is needed, then kept for every mount.
  const ART = {};
  const art = (key) => {
    if (!ART[key]) {
      ART[key] = {
        big: () => niche(560, 584),
        panel: () => niche(286, 500, { band: false, r: 16 }),
        small: () => niche(168, 300, { band: false, r: 14 }),
        week: () => garland(904, [85, 268.5, 452, 635.5, 819]),
        weekMini: () => garland(240, [24, 72, 120, 168, 216]),
      }[key]();
    }
    return ART[key];
  };

  // The mosaic of the 99, painted on one canvas: 11 x 9 stars.
  const COLS = 11;
  const ROWS = 9;
  const CW = 56;
  const CH = 50;

  // In the catalog, `#nn-catalog button { background: none; border: 0; ... }` outranks
  // any class rule, so the app's own rules are lifted above it (and match
  // just the same outside the catalog).
  const lift = (text) => text.replace(/^\.nm-/gm, ':is(#nn-catalog, .nm) .nm-');

  function css(F, A) {
    return lift(`
.nm { position: relative; width: 100%; height: 100%; overflow: hidden; --bg: ${ROOM}; background: var(--bg) ${TILE}; color: ${CREAM};
  font: 400 20px/1.3 ${F}; user-select: none; -webkit-user-select: none; touch-action: none; -webkit-tap-highlight-color: transparent; }
.nm * { box-sizing: border-box; }
:where(.nm) button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; outline: none;
  -webkit-tap-highlight-color: transparent; }
.nm .ar { font-family: ${A}; direction: rtl; unicode-bidi: isolate; }
.nm [hidden] { display: none !important; }
.nm-view { position: absolute; inset: 0; }
.nm svg.art { position: absolute; left: 0; top: 0; display: block; }
.nm .k-fr { fill: ${GOLD}; }
.nm .k-ac { fill: var(--ac); }
.nm .k-sp { fill: var(--sp); }
.nm .k-in { fill: ${CREAM}; }
.nm .k-bead { fill: ${GOLD}; opacity: .55; }

.nm-head { position: absolute; left: 80px; right: 150px; top: 6px; height: 74px; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.nm-title { font-weight: 600; font-size: 30px; letter-spacing: -.01em; }
.nm-sub { font-size: 16px; color: rgba(251,243,226,.72); }

/* the 99 */
.nm-panel { position: absolute; left: 30px; top: 88px; width: 286px; height: 500px; --ac: ${TEAL}; --sp: #17403c; }
.nm-panel .in { position: absolute; left: 44px; right: 44px; top: 84px; bottom: 30px; display: flex; flex-direction: column; align-items: center; color: ${INK}; text-align: center; }
.nm-panel .lab { font-size: 15px; font-weight: 600; color: ${MUTED}; letter-spacing: .04em; text-transform: uppercase; }
.nm-panel .cnt { font-weight: 600; font-size: 52px; line-height: 1; margin-top: 4px; color: ${TEAL}; }
.nm-panel .cnt small { font-size: 22px; color: ${MUTED}; }
.nm-panel .wk { margin-top: 18px; }
.nm-panel .garland { width: 150px; height: 62px; margin-top: 2px; }
.nm-panel .wkn { font-size: 15px; color: ${MUTED}; }
.nm-go { margin-top: 12px; height: 54px; width: 150px; border-radius: 27px; font-weight: 600; font-size: 16px; line-height: 1.1; background: ${GOLD}; color: ${INK};
  box-shadow: 0 4px 0 ${GOLD_DEEP}; }
.nm-go:active { transform: translateY(3px); box-shadow: 0 1px 0 ${GOLD_DEEP}; }
.nm-legend { margin-top: auto; display: flex; flex-direction: column; gap: 6px; font-size: 14px; color: ${MUTED}; align-items: flex-start; }
.nm-legend span { display: flex; align-items: center; gap: 8px; }
.nm-legend i { width: 16px; height: 16px; border-radius: 50%; background: ${GOLD}; }
.nm-legend i { background: ${GOLD}; }
.nm-legend i.s { background: #6f948e; }
.nm-legend i.r { background: ${TEAL}; border: 2px solid ${CREAM}; box-shadow: 0 0 0 1px ${TEAL}; }
.nm-pill { position: absolute; height: 48px; padding: 0 6px; border-radius: 24px; display: inline-flex; align-items: center; gap: 2px;
  font-weight: 600; font-size: 17px; border: 2px solid rgba(251,243,226,.32); color: ${CREAM}; }
.nm-pill b { font-weight: 600; padding: 4px 10px; border-radius: 14px; opacity: .6; }
.nm-pill b.on { background: ${CREAM}; color: ${ROOM}; opacity: 1; }
.nm-stars { position: absolute; left: 362px; top: 112px; width: 616px; height: 450px; }
.nm .mosaic { display: block; }

/* one Name */
.nm-niche { position: absolute; left: 232px; top: 8px; width: 560px; height: 584px; }
.nm-card { position: absolute; left: 78px; right: 78px; top: 82px; bottom: 70px; display: flex; flex-direction: column; align-items: center; text-align: center; color: ${INK}; }
.nm-badge { position: relative; width: 52px; height: 52px; flex: none; }
.nm-badge svg { position: absolute; inset: 0; }
.nm-badge span { position: absolute; inset: 0; display: grid; place-items: center; font-weight: 600; font-size: 17px; color: ${CREAM}; }
.nm-grp { margin-top: 6px; font-size: 14px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--ac); }
.nm-ar { height: 128px; display: flex; align-items: center; justify-content: center; font-size: 88px; line-height: 1; white-space: nowrap; color: ${INK}; }
.nm-ar.long { font-size: 54px; }
.nm-ar.on { color: var(--ac); }
.nm-tr { font-weight: 600; font-size: 32px; letter-spacing: -.01em; color: var(--ac); }
.nm-mean { font-size: 21px; line-height: 1.28; margin-top: 4px; max-width: 390px; }
.nm-rule { margin: 10px 0 6px; flex: none; }
.nm-daily { font-size: 17px; line-height: 1.35; color: ${MUTED}; max-width: 380px; }
.nm-row { margin-top: auto; display: flex; gap: 14px; align-items: center; }
.nm-say { width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; background: var(--ac); color: ${CREAM}; box-shadow: 0 4px 0 rgba(0,0,0,.28); }
.nm-say:active { transform: translateY(3px); box-shadow: 0 1px 0 rgba(0,0,0,.28); }
.nm-say.wait { opacity: .6; }
.nm-say.on { background: ${GOLD}; color: ${INK}; }
.nm-say.off { background: #d8ccb2; color: ${MUTED}; box-shadow: none; }
.nm-know { height: 56px; padding: 0 20px 0 14px; border-radius: 28px; display: inline-flex; align-items: center; gap: 8px; font-weight: 600; font-size: 19px;
  border: 3px solid ${GOLD}; color: ${INK}; }
.nm-know svg path { fill: none; stroke: ${GOLD_DEEP}; stroke-width: 2.4; }
.nm-know.on { background: ${GOLD}; }
.nm-know.on svg path { fill: ${INK}; stroke: none; }
.nm-know:active { transform: translateY(2px); }
.nm-src { position: absolute; left: 70px; right: 70px; bottom: 44px; text-align: center; font-size: 13px; color: ${MUTED}; }
.nm-nav { position: absolute; bottom: 22px; width: 186px; height: 56px; border-radius: 28px; display: inline-flex; align-items: center; justify-content: center;
  gap: 8px; font-weight: 600; font-size: 17px; color: ${CREAM}; border: 2px solid rgba(251,243,226,.4); white-space: nowrap; }
.nm-nav svg path { fill: none; stroke: currentColor; stroke-width: 2; }
.nm-nav:active { background: rgba(251,243,226,.16); }
.nm-arrow { position: absolute; top: 262px; width: 70px; height: 70px; border-radius: 50%; display: grid; place-items: center;
  border: 2px solid rgba(251,243,226,.4); color: ${CREAM}; }
.nm-arrow:active { background: rgba(251,243,226,.16); }
.nm-arrow.off { opacity: .2; pointer-events: none; }

/* this week */
.nm-garland { position: absolute; left: 60px; top: 78px; }
.nm .string { fill: none; stroke: ${GOLD}; stroke-width: 2.4; }
.nm .lt .cord { fill: ${GOLD}; }
.nm .lt .cap { fill: ${GOLD}; }
.nm .lt .body { fill: rgba(251,243,226,.12); stroke: ${GOLD}; stroke-width: 2; }
.nm .lt .win { fill: rgba(251,243,226,.18); }
.nm .lt.seen .body { fill: rgba(251,243,226,.55); }
.nm .lt.lit .body { fill: ${GOLD}; }
.nm .lt.lit .win { fill: #fff3c9; }
.nm-wk { position: absolute; left: 60px; right: 60px; top: 176px; height: 300px; display: flex; justify-content: space-between; }
.nm-wcard { position: relative; width: 168px; height: 300px; color: ${INK}; --ac: ${TEAL}; --sp: #17403c; }
.nm-wcard .in { position: absolute; left: 22px; right: 22px; top: 50px; bottom: 14px; display: flex; flex-direction: column; align-items: center; text-align: center; }
.nm-wcard .num { font-size: 14px; font-weight: 600; color: var(--ac); }
.nm-wcard .a { height: 74px; display: flex; align-items: center; font-size: 40px; line-height: 1; white-space: nowrap; }
.nm-wcard .a.long { font-size: 22px; }
.nm-wcard .t { font-weight: 600; font-size: 18px; color: var(--ac); line-height: 1.15; }
.nm-wcard .m { font-size: 14px; line-height: 1.25; margin-top: 6px; color: ${MUTED}; }
.nm-wcard .ok { margin-top: auto; height: 26px; }
.nm-wcard.on .a { color: var(--ac); }
.nm-wbar { position: absolute; left: 60px; right: 60px; bottom: 26px; height: 64px; display: flex; align-items: center; justify-content: space-between; }
.nm-btn { height: 60px; padding: 0 26px; border-radius: 30px; display: inline-flex; align-items: center; justify-content: center; gap: 10px; white-space: nowrap;
  font-weight: 600; font-size: 20px; background: ${GOLD}; color: ${INK}; box-shadow: 0 4px 0 ${GOLD_DEEP}; }
.nm-btn:active { transform: translateY(3px); box-shadow: 0 1px 0 ${GOLD_DEEP}; }
.nm-btn.ghost { background: transparent; color: ${CREAM}; border: 2px solid rgba(251,243,226,.4); box-shadow: none; }
.nm-btn.ghost.off { opacity: .25; pointer-events: none; }

.nm-toast { position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); padding: 10px 22px; border-radius: 22px; background: ${INK};
  color: ${CREAM}; font-weight: 600; font-size: 19px; white-space: nowrap; pointer-events: none; z-index: 6; }
`);
  }

  const ICON = {
    left: '<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>',
    right:
      '<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 5.5L16 12l-6.5 6.5"/></svg>',
    hear: '<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18.3 6.3a8 8 0 0 1 0 11.4"/></svg>',
    quiet: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
    stop: '<svg viewBox="0 0 24 24" width="22" height="22"><rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor"/></svg>',
    star: `<svg viewBox="0 0 30 30" width="28" height="28"><path d="${star8(15, 15, 13)}"/></svg>`,
  };

  NNApps.register({
    id: 'names',
    mount(el, ctx) {
      const { sound, palette, store } = ctx;
      // A sound must never stop a tap from doing its work.
      const tap = () => {
        try {
          sound.ui.tap();
        } catch {
          /* no sound this time */
        }
      };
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

      const root = make('div', 'nm', el);
      make('style', '', root).textContent = css(palette.font, palette.arabic);
      on(root, 'contextmenu', (e) => e.preventDefault());
      let swallowClick = false;
      on(root, 'click', (e) => {
        if (swallowClick) {
          swallowClick = false;
          return;
        }
        for (let n = e.target; n && n !== root; n = n.parentNode) {
          const fn = handlers.get(n);
          if (fn) {
            fn(e);
            return;
          }
        }
      });

      // ------------------------------------------------------ store --

      let lang = store.get('lang', 'bs') === 'en' ? 'en' : 'bs';
      const t = (k) => T[k][lang];
      const readMap = (key) => {
        const v = store.get(key, null);
        return v && typeof v === 'object' ? v : {};
      };
      const heard = readMap('heard');
      const learned = readMap('learned');
      let starsDirty = true; // the mosaic needs painting again
      const seen = readMap('seen');
      const isSeen = (n) => !!seen[n] || Number(heard[n]) > 0;
      function markSeen(n) {
        if (seen[n]) return;
        seen[n] = 1;
        starsDirty = true;
        store.set('seen', seen);
      }
      const WEEKS = Math.ceil(NAMES.length / 5);
      const week = (() => {
        const w = store.get('week', null);
        const now = Date.now();
        let group = w && Number.isInteger(w.group) ? clamp(w.group, 0, WEEKS - 1) : 0;
        let since = w && Number.isFinite(w.since) ? w.since : now;
        // A week on, the next five (one step only, however long it has been).
        if (now - since >= WEEK_MS) {
          group = (group + 1) % WEEKS;
          since = now;
        }
        const out = { group, since };
        store.set('week', out);
        return out;
      })();
      const weekNames = () => NAMES.slice(week.group * 5, week.group * 5 + 5);
      const isLearned = (n) => !!learned[n];
      const learnedCount = () => NAMES.reduce((k, nm) => k + (isLearned(nm.n) ? 1 : 0), 0);
      function setLearned(n, v) {
        if (v) learned[n] = 1;
        else delete learned[n];
        starsDirty = true;
        store.set('learned', learned);
      }

      // ------------------------------------------------- recitation --

      // One <audio> per ayah file, made when first needed and kept (a few),
      // so a Name heard again, or its neighbour in the same ayah, costs no
      // new download. Never fetched ahead, never retried by itself.
      const players = new Map(); // url -> HTMLAudioElement, oldest first
      let clip = null; // { n, audio, url, to, onEnd, onFail, stall, started, fadeAt }
      let raf = 0;
      let speaking = false;
      let view = 'grid';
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
          paintSay();
        });
        on(a, 'ended', () => {
          if (clip && clip.audio === a) finish(clip);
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

      function syncBusy() {
        ctx.setBusy(speaking || !!seq);
      }
      function setSpeaking(v) {
        if (speaking === v) return;
        speaking = v;
        syncBusy();
      }

      /** Plays Name n's word. False if it has no recitation. */
      function recite(n, opts = {}) {
        const r = RECITED[n];
        if (!r) return false;
        hush();
        const [s, a, from, to] = r;
        const url = `${AUDIO}${pad3(s)}${pad3(a)}.mp3`;
        const audio = playerFor(url);
        const c = { n, audio, url, to: to / 1000, ...opts, started: false, stall: 0, fadeAt: 0 };
        clip = c;
        audio.muted = sound.muted();
        audio.volume = 1;
        audio.currentTime = from / 1000;
        c.stall = later(() => {
          if (clip === c && !c.started) {
            if (players.get(url) === audio) players.delete(url);
            failed(c);
            drop(audio);
          }
        }, STALL_MS);
        const p = audio.play();
        if (p && p.catch) {
          p.catch((err) => {
            if (clip === c && !(err && err.name === 'AbortError')) failed(c);
          });
        }
        setSpeaking(true);
        raf = raf || requestAnimationFrame(tick);
        heard[n] = (Number(heard[n]) || 0) + 1;
        store.set('heard', heard);
        if (sound.muted()) toast(t('muted'));
        paintSay();
        return true;
      }
      /** Stops the recitation without telling anyone. */
      function hush() {
        const c = clip;
        clip = null;
        if (c) {
          cancel(c.stall);
          if (!c.audio.paused) c.audio.pause();
          c.audio.volume = 1;
        }
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        setSpeaking(false);
        paintSay();
      }
      function finish(c) {
        if (clip !== c) return;
        hush();
        if (c.onEnd) c.onEnd();
      }
      function failed(c) {
        if (clip !== c) return;
        hush();
        if (c.onFail) c.onFail();
        toast(navigator.onLine ? t('failed') : t('offline'));
      }
      // Runs only while a word plays: stops at its end with a short fade.
      function tick(now) {
        raf = 0;
        const c = clip;
        if (!c || disposed) return;
        if (c.started && !c.fadeAt && c.audio.currentTime >= c.to - 0.06) c.fadeAt = now;
        if (c.fadeAt) {
          const k = (now - c.fadeAt) / 110;
          c.audio.volume = clamp(1 - k, 0, 1);
          if (k >= 1) {
            finish(c);
            return;
          }
        }
        raf = requestAnimationFrame(tick);
      }
      on(document, 'visibilitychange', () => {
        if (document.hidden) stopAll();
      });

      let toastNode = null;
      let toastTimer = 0;
      function toast(text) {
        if (!toastNode) toastNode = make('div', 'nm-toast', root);
        toastNode.textContent = text;
        toastNode.hidden = false;
        cancel(toastTimer);
        toastTimer = later(() => {
          toastNode.hidden = true;
        }, 3000);
      }

      const isLong = (ar) => ar.length > 14;
      const setColours = (node, g) => {
        node.style.setProperty('--ac', g.ac);
        node.style.setProperty('--sp', g.sp);
      };

      // ----------------------------------------------------- the 99 --

      const gridView = make('div', 'nm-view', root);
      const head = make('div', 'nm-head', gridView);
      const hTitle = make('div', 'nm-title', head);
      const hSub = make('div', 'nm-sub', head);
      const panel = make('div', 'nm-panel', gridView);
      panel.innerHTML = art('panel');
      const pin = make('div', 'in', panel);
      const pLab = make('div', 'lab', pin);
      const pCnt = make('div', 'cnt', pin);
      const pWk = make('div', 'lab wk', pin);
      const pGar = make('div', '', pin);
      pGar.innerHTML = art('weekMini');
      const pWkn = make('div', 'wkn', pin);
      const goWeek = button('nm-go', pin, '', () => openWeek());
      const legend = make('div', 'nm-legend', pin);
      const starsBox = make('div', 'nm-stars', gridView);
      const mosaic = make('canvas', 'mosaic', starsBox);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      mosaic.width = Math.round(COLS * CW * dpr);
      mosaic.height = Math.round(ROWS * CH * dpr);
      mosaic.style.width = `${COLS * CW}px`;
      mosaic.style.height = `${ROWS * CH}px`;
      const STAR_O = new Path2D(star8(0, 0, 20));
      const STAR_I = new Path2D(star8(0, 0, 14.5));
      let pressed = 0;

      /** Paints one star of the mosaic (n), or all of them. */
      function drawStars(only) {
        const g = mosaic.getContext('2d');
        if (!g) return;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.font = `500 14px ${palette.font}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const first = week.group * 5 + 1;
        for (let n = only || 1; n <= (only || 99); n++) {
          const x = ((n - 1) % COLS) * CW + CW / 2;
          const y = Math.floor((n - 1) / COLS) * CH + CH / 2;
          g.clearRect(x - CW / 2, y - CH / 2, CW, CH);
          g.save();
          g.translate(x, y);
          const ok = isLearned(n);
          const lit = n === pressed;
          // not yet learned: deep teal; learned: gold; this week's five: a cream ring
          g.fillStyle = lit ? CREAM : ok ? GOLD : TEAL;
          g.fill(STAR_O);
          if (n >= first && n < first + 5) {
            g.lineWidth = 2.5;
            g.strokeStyle = CREAM;
            g.stroke(STAR_O);
          }
          if (!ok && !lit && isSeen(n)) {
            g.fillStyle = 'rgba(251,243,226,.16)';
            g.fill(STAR_I);
          } else {
            g.lineWidth = 1;
            g.strokeStyle = ok || lit ? 'rgba(41,30,19,.22)' : 'rgba(251,243,226,.14)';
            g.stroke(STAR_I);
          }
          g.fillStyle = ok || lit ? INK : 'rgba(251,243,226,.88)';
          g.fillText(String(n), 0, 1);
          g.restore();
        }
      }
      const starAt = (e) => {
        const r = mosaic.getBoundingClientRect();
        const col = Math.floor(((e.clientX - r.left) / r.width) * COLS);
        const row = Math.floor(((e.clientY - r.top) / r.height) * ROWS);
        const n = row * COLS + col + 1;
        return col >= 0 && col < COLS && row >= 0 && row < ROWS && n <= 99 ? n : 0;
      };
      on(mosaic, 'pointerdown', (e) => {
        const n = starAt(e);
        if (!n) return;
        const was = pressed;
        pressed = n;
        if (was) drawStars(was);
        drawStars(n);
      });
      const unpress = () => {
        const was = pressed;
        pressed = 0;
        if (was) drawStars(was);
      };
      on(mosaic, 'pointercancel', unpress);
      on(mosaic, 'pointerleave', unpress);
      on(mosaic, 'click', (e) => {
        const n = starAt(e);
        unpress();
        if (n) openName(n, true);
      });

      function paintMini(svg) {
        const list = weekNames();
        svg.querySelectorAll('.lt').forEach((node, k) => {
          const nm = list[k];
          node.style.display = nm ? '' : 'none';
          node.classList.toggle('lit', !!nm && isLearned(nm.n));
          node.classList.toggle('seen', !!nm && !isLearned(nm.n) && isSeen(nm.n));
        });
      }

      function paintGrid() {
        root.style.setProperty('--bg', ROOM);
        hTitle.textContent = t('title');
        hSub.textContent = t('sub');
        pLab.textContent = t('learned');
        pCnt.innerHTML = `${learnedCount()}<small> / 99</small>`;
        pWk.textContent = t('thisWeek');
        const list = weekNames();
        pWkn.textContent = `${t('names')} ${list[0].n}–${list[list.length - 1].n}`;
        goWeek.textContent = t('goWeek');
        legend.innerHTML = `<span><i></i>${t('legendGold')}</span><span><i class="s"></i>${t('legendSeen')}</span><span><i class="r"></i>${t('legendRing')}</span>`;
        paintMini(pGar);
        if (starsDirty) {
          starsDirty = false;
          drawStars();
        }
      }

      // -------------------------------------------------- one Name --

      const nameView = make('div', 'nm-view', root);
      const nicheBox = make('div', 'nm-niche', nameView);
      const card = make('div', 'nm-card', nicheBox);
      const badge = make('div', 'nm-badge', card);
      badge.innerHTML = `<svg viewBox="0 0 52 52" width="52" height="52"><path d="${star8(26, 26, 25)}" fill="var(--ac)"/><path d="${star8(26, 26, 19)}" fill="none" stroke="${GOLD}" stroke-width="1.6"/></svg>`;
      const badgeNum = make('span', '', badge);
      const grp = make('div', 'nm-grp', card);
      const nAr = make('div', 'nm-ar ar', card);
      nAr.lang = 'ar';
      const nTr = make('div', 'nm-tr', card);
      const nMean = make('div', 'nm-mean', card);
      const rule = make('div', 'nm-rule', card);
      rule.innerHTML = `<svg viewBox="0 0 120 14" width="120" height="14"><path d="M0 7H48M72 7H120" stroke="${GOLD}" stroke-width="2"/><path d="${star8(60, 7, 7)}" fill="${GOLD}"/></svg>`;
      const nDaily = make('div', 'nm-daily', card);
      const row = make('div', 'nm-row', card);
      const say = button('nm-say', row, ICON.hear, () => {
        if (clip && clip.n === cur) {
          tap();
          hush();
        } else if (!recite(cur)) toast(t('noRec'));
      });
      const know = button('nm-know', row, '', () => {
        setLearned(cur, !isLearned(cur));
        paintKnow();
        tap();
      });
      const nSrc = make('div', 'nm-src', nicheBox);
      const prevBtn = button('nm-arrow', nameView, ICON.left, () => turnName(-1));
      prevBtn.style.left = '60px';
      const nextBtn = button('nm-arrow', nameView, ICON.right, () => turnName(1));
      nextBtn.style.right = '60px';
      const toAll = button('nm-nav', nameView, '', () => {
        openGrid();
        tap();
      });
      toAll.style.left = '22px';
      const toWeek = button('nm-nav', nameView, '', () => openWeek());
      toWeek.style.right = '22px';

      let cur = 1;
      let lastGroup = null;

      function paintSay() {
        if (view !== 'name') return;
        const mine = !!clip && clip.n === cur;
        say.classList.toggle('on', mine && clip.started);
        say.classList.toggle('wait', mine && !clip.started);
        nAr.classList.toggle('on', mine && clip.started);
      }
      function paintKnow() {
        const v = isLearned(cur);
        know.classList.toggle('on', v);
        know.innerHTML = `${ICON.star}<span>${v ? t('knowOn') : t('know')}</span>`;
      }

      function paintName() {
        if (!nicheBox.querySelector('svg.art')) nicheBox.insertAdjacentHTML('afterbegin', art('big'));
        const nm = NAMES[cur - 1];
        const g = GROUP_OF[cur];
        if (g !== lastGroup) {
          lastGroup = g;
          setColours(nameView, g);
        }
        root.style.setProperty('--bg', g.bg);
        badgeNum.textContent = String(cur);
        grp.textContent = g[lang];
        nAr.textContent = nm.ar;
        nAr.classList.toggle('long', isLong(nm.ar));
        nTr.textContent = nm.tr[lang];
        nMean.textContent = nm.mean[lang];
        nDaily.textContent = DAILY[cur - 1][lang === 'bs' ? 0 : 1];
        const r = RECITED[cur];
        say.classList.toggle('off', !r);
        say.innerHTML = r ? ICON.hear : ICON.quiet;
        nSrc.textContent = r ? `${t('recBy')} ${r[0]}:${r[1]}, ${SURAH[r[0]] || ''}` : t('noRec');
        toAll.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22"><path d="${star8(12, 12, 9)}"/></svg><span>${t('all99')}</span>`;
        toWeek.innerHTML = `<span>${t('thisWeek')}</span>`;
        prevBtn.classList.toggle('off', cur <= 1);
        nextBtn.classList.toggle('off', cur >= NAMES.length);
        paintKnow();
        paintSay();
      }

      function turnName(dir) {
        const to = clamp(cur + dir, 1, NAMES.length);
        if (to === cur) return;
        hush();
        cur = to;
        markSeen(cur);
        paintName();
        if (!recite(cur)) tap();
      }

      // Swipe left or right for the next Name.
      let swipe = null;
      on(nameView, 'pointerdown', (e) => {
        swipe = { x: e.clientX, y: e.clientY };
      });
      on(nameView, 'pointerup', (e) => {
        if (!swipe) return;
        const dx = e.clientX - swipe.x;
        const dy = e.clientY - swipe.y;
        swipe = null;
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) {
          swallowClick = true;
          later(() => {
            swallowClick = false;
          }, 400);
          turnName(dx < 0 ? 1 : -1);
        }
      });
      on(nameView, 'pointercancel', () => {
        swipe = null;
      });

      // ------------------------------------------------- this week --

      const weekView = make('div', 'nm-view', root);
      const wHead = make('div', 'nm-head', weekView);
      const wTitle = make('div', 'nm-title', wHead);
      const wSub = make('div', 'nm-sub', wHead);
      const wGar = make('div', 'nm-garland', weekView);
      const wRow = make('div', 'nm-wk', weekView);
      const wCards = [0, 1, 2, 3, 4].map((k) => {
        const b = button('nm-wcard', wRow, '', () => {
          const nm = weekNames()[k];
          if (nm) openName(nm.n, true);
        });
        const inner = make('div', 'in', b);
        const nn = make('div', 'num', inner);
        const a = make('div', 'a ar', inner);
        a.lang = 'ar';
        const tt = make('div', 't', inner);
        const m = make('div', 'm', inner);
        const ok = make('div', 'ok', inner);
        return { b, nn, a, tt, m, ok };
      });
      const wBar = make('div', 'nm-wbar', weekView);
      const wPrev = button('nm-btn ghost', wBar, '', () => moveWeek(-1));
      const playAll = button('nm-btn', wBar, '', () => (seq ? stopAll() : playWeek()));
      const wNext = button('nm-btn ghost', wBar, '', () => moveWeek(1));
      let seq = null; // { k } the Name in the week being heard
      let seqTimer = 0;

      function paintPlayAll() {
        playAll.innerHTML = seq ? `${ICON.stop}<span>${t('stop')}</span>` : `${ICON.play}<span>${t('hearAll')}</span>`;
      }

      function paintWeek() {
        if (!wGar.firstChild) {
          wGar.innerHTML = art('week');
          wCards.forEach((c) => c.b.insertAdjacentHTML('afterbegin', art('small')));
        }
        root.style.setProperty('--bg', ROOM);
        const list = weekNames();
        const k = list.filter((nm) => isLearned(nm.n)).length;
        wTitle.textContent = `${t('thisWeek')} · ${t('names')} ${list[0].n}–${list[list.length - 1].n}`;
        wSub.textContent = k === list.length ? t('weekDone') : t('weekSub').replace('{k}', k).replace('{n}', list.length);
        paintMini(wGar);
        wCards.forEach((c, j) => {
          const nm = list[j];
          c.b.hidden = !nm;
          if (!nm) return;
          c.nn.textContent = String(nm.n);
          c.a.textContent = nm.ar;
          c.a.classList.toggle('long', isLong(nm.ar));
          c.tt.textContent = nm.tr[lang];
          c.m.textContent = nm.mean[lang];
          c.ok.innerHTML = isLearned(nm.n) ? `<svg viewBox="0 0 26 26" width="26" height="26"><path d="${star8(13, 13, 12)}" fill="${GOLD}"/></svg>` : '';
        });
        wPrev.innerHTML = `${ICON.left}<span>${t('prevFive')}</span>`;
        wNext.innerHTML = `<span>${t('nextFive')}</span>${ICON.right}`;
        wPrev.classList.toggle('off', week.group <= 0);
        wNext.classList.toggle('off', week.group >= WEEKS - 1);
        paintPlayAll();
      }

      function moveWeek(dir) {
        const to = clamp(week.group + dir, 0, WEEKS - 1);
        if (to === week.group) return;
        tap();
        stopAll();
        week.group = to;
        week.since = Date.now();
        starsDirty = true;
        store.set('week', week);
        paintWeek();
      }

      /** The week's Names one after the other, with a breath between. */
      function playWeek() {
        tap();
        seq = { k: 0 };
        syncBusy();
        paintPlayAll();
        step();
      }
      function step() {
        const list = weekNames();
        if (!seq || seq.k >= list.length) {
          stopAll();
          return;
        }
        const k = seq.k;
        const nm = list[k];
        wCards.forEach((c, j) => c.b.classList.toggle('on', j === k));
        const next = () => {
          if (!seq) return;
          seq.k = k + 1;
          cancel(seqTimer);
          seqTimer = later(step, 1100);
        };
        // A Name with no recitation is shown for a moment, quietly.
        if (!recite(nm.n, { onEnd: next, onFail: () => stopAll() })) {
          cancel(seqTimer);
          seqTimer = later(next, 1600);
        }
      }

      function stopAll() {
        hush();
        cancel(seqTimer);
        seqTimer = 0;
        const was = !!seq;
        seq = null;
        wCards.forEach((c) => c.b.classList.remove('on'));
        if (was) {
          paintPlayAll();
          syncBusy();
        }
      }

      // ------------------------------------------------ navigation --

      const langBtn = button('nm-pill', root, '', () => {
        tap();
        lang = lang === 'bs' ? 'en' : 'bs';
        store.set('lang', lang);
        paintLang();
        if (view === 'grid') paintGrid();
        else if (view === 'name') paintName();
        else paintWeek();
      });
      langBtn.style.left = '80px';
      langBtn.style.top = '16px';
      function paintLang() {
        langBtn.innerHTML = `<b class="${lang === 'bs' ? 'on' : ''}">BS</b><b class="${lang === 'en' ? 'on' : ''}">EN</b>`;
      }

      let from = 'grid'; // where a Name was opened from, for Back
      function show(v) {
        stopAll();
        view = v;
        gridView.hidden = v !== 'grid';
        nameView.hidden = v !== 'name';
        weekView.hidden = v !== 'week';
      }
      function openGrid() {
        show('grid');
        paintGrid();
      }
      function openName(n, speak) {
        from = view === 'week' ? 'week' : 'grid';
        cur = n;
        markSeen(n);
        show('name');
        paintName();
        if (!speak || !recite(n)) tap();
      }
      function openWeek() {
        show('week');
        paintWeek();
        tap();
      }

      ctx.onBack(() => {
        if (view === 'grid') return false;
        tap();
        if (view === 'name' && from === 'week') {
          show('week');
          paintWeek();
        } else openGrid();
        return true;
      });

      // Today's Name: the first of this week's five not yet learned (or, when
      // all five are, one of them by the day). Shown quietly; nothing is
      // fetched until the speaker is tapped.
      function todayName() {
        const list = weekNames();
        const open = list.find((nm) => !isLearned(nm.n));
        if (open) return open.n;
        const day = Math.floor((Date.now() - week.since) / 86400000);
        return list[clamp(day, 0, 99) % list.length].n;
      }
      paintLang();
      from = 'grid';
      cur = todayName();
      markSeen(cur);
      show('name');
      paintName();
      later(() => {
        if (view !== 'grid' && starsDirty) {
          starsDirty = false;
          drawStars();
        }
      }, 700);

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

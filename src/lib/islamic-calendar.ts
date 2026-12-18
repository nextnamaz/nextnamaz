import type { SupportedLocale } from '@/types/locale';

/**
 * The Islamic calendar slide: which Hijri day a date is, which days matter,
 * and every word the slide shows, in each display language.
 *
 * Hijri dates come from the browser's Umm al-Qura calendar (Intl, calendar
 * "islamic-umalqura"), numbers only. Every name is written out here rather
 * than taken from Intl: Chrome has no Bosnian month names, and date-fns has
 * no Urdu. A TV browser without the calendar makes `hijriAvailable()` false,
 * and the slide is then left out rather than shown wrong.
 *
 * All dates are local noon, so a daylight-saving change never moves a day.
 */

// --- Dates ---

export interface HijriDate {
  day: number;
  /** 1 Muharram … 12 Dhu al-Hijjah. */
  month: number;
  year: number;
}

export const noon = (year: number, month: number, day: number): Date => new Date(year, month, day, 12);
export const addDays = (date: Date, days: number): Date =>
  noon(date.getFullYear(), date.getMonth(), date.getDate() + days);
export const sameDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
/** 0 for Monday … 6 for Sunday. */
export const mondayIndex = (date: Date): number => (date.getDay() + 6) % 7;

let formatter: Intl.DateTimeFormat | null | undefined;
function hijriFormatter(): Intl.DateTimeFormat | null {
  if (formatter !== undefined) return formatter;
  try {
    const f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric' });
    formatter = f.resolvedOptions().calendar === 'islamic-umalqura' ? f : null;
  } catch {
    formatter = null;
  }
  return formatter;
}

/** False on a browser without the Umm al-Qura calendar. */
export function hijriAvailable(): boolean {
  return hijriFormatter() !== null;
}

/**
 * The Hijri date of a day. `offset` moves the whole calendar by days, for a
 * community whose own calendar runs a day before (-1) or after (+1) Umm al-Qura.
 */
export function toHijri(date: Date, offset = 0): HijriDate {
  const f = hijriFormatter();
  if (!f) throw new Error('Umm al-Qura calendar unavailable');
  // One day later means each Islamic date falls a day later: read yesterday's.
  const parts = Object.fromEntries(f.formatToParts(addDays(date, -offset)).map((p) => [p.type, p.value]));
  return { day: Number(parts.day), month: Number(parts.month), year: parseInt(parts.year ?? '', 10) };
}

// --- Important days ---

export type OccasionKey =
  | 'newYear' | 'ashura' | 'mawlid' | 'miraj' | 'baraah'
  | 'ramadan' | 'qadr' | 'fitr' | 'arafah' | 'adha';

interface OccasionRule {
  key: OccasionKey;
  month: number;
  day: number;
  /** A night begins at maghrib the evening before its Hijri date, and is marked on that evening. */
  night?: boolean;
}

export const OCCASIONS: readonly OccasionRule[] = [
  { key: 'newYear', month: 1, day: 1 },
  { key: 'ashura', month: 1, day: 10 },
  { key: 'mawlid', month: 3, day: 12 },
  { key: 'miraj', month: 7, day: 27, night: true },
  { key: 'baraah', month: 8, day: 15, night: true },
  { key: 'ramadan', month: 9, day: 1 },
  { key: 'qadr', month: 9, day: 27, night: true },
  { key: 'fitr', month: 10, day: 1 },
  { key: 'arafah', month: 12, day: 9 },
  { key: 'adha', month: 12, day: 10 },
];

export interface Occasion {
  key: OccasionKey;
  night: boolean;
}

/** The important days that fall on a date (a night on the evening it begins). */
export function occasionsOn(date: Date, offset = 0): Occasion[] {
  const today = toHijri(date, offset);
  const tomorrow = toHijri(addDays(date, 1), offset);
  return OCCASIONS.filter((o) => {
    const h = o.night ? tomorrow : today;
    return h.month === o.month && h.day === o.day;
  }).map((o) => ({ key: o.key, night: !!o.night }));
}

export interface UpcomingOccasion extends Occasion {
  date: Date;
  /** 0 today, 1 tomorrow, … */
  days: number;
}

/** The next `count` important days, today's included. Every one recurs within a Hijri year. */
export function upcomingOccasions(from: Date, count: number, offset = 0): UpcomingOccasion[] {
  const found: UpcomingOccasion[] = [];
  for (let days = 0; days < 360 && found.length < count; days++) {
    const date = addDays(from, days);
    for (const o of occasionsOn(date, offset)) if (found.length < count) found.push({ ...o, date, days });
  }
  return found;
}

// --- Words ---

export interface CalendarWords {
  months: readonly string[];
  weekdays: readonly string[];
  /** Short weekday names for the grid's header, Monday first. */
  weekdaysShort: readonly string[];
  hijriMonths: readonly string[];
  /** "8 February", "8. februar", "8 de febrero"; with the year when given. */
  date: (day: number, month: string, year?: number) => string;
  /** "1 Ramadan 1448", "1. ramazan 1448." */
  hijriDate: (day: number, month: string, year: number) => string;
  today: string;
  tonight: string;
  tomorrow: string;
  tomorrowNight: string;
  inDays: (n: number) => string;
  comingUp: string;
  /** Full name for the list, short for a day's square. */
  occasions: Record<OccasionKey, readonly [full: string, short: string]>;
}

export const ARABIC_HIJRI_MONTHS = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'] as const;

const firstUpper = (s: string, locale: string) => s.charAt(0).toLocaleUpperCase(locale) + s.slice(1);
export { firstUpper };

export const CALENDAR_WORDS: Record<SupportedLocale, CalendarWords> = {
  en: {
    months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    weekdays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    weekdaysShort: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    hijriMonths: ['Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Thani', 'Jumada al-Ula', 'Jumada al-Akhirah', 'Rajab', 'Shaban', 'Ramadan', 'Shawwal', 'Dhul-Qadah', 'Dhul-Hijjah'],
    date: (d, m, y) => `${d} ${m}${y ? ` ${y}` : ''}`,
    hijriDate: (d, m, y) => `${d} ${m} ${y}`,
    today: 'Today', tonight: 'Tonight', tomorrow: 'Tomorrow', tomorrowNight: 'Tomorrow night',
    inDays: (n) => `in ${n} days`,
    comingUp: 'Coming up',
    occasions: {
      newYear: ['Islamic New Year', 'New Year'], ashura: ['Ashura', 'Ashura'], mawlid: ['Mawlid an-Nabi', 'Mawlid'],
      miraj: ["Isra and Mi'raj", "Mi'raj"], baraah: ["Laylat al-Bara'ah", "Bara'ah"], ramadan: ['Ramadan begins', 'Ramadan'],
      qadr: ['Laylat al-Qadr', 'Qadr'], fitr: ['Eid al-Fitr', 'Eid'], arafah: ['Day of Arafah', 'Arafah'], adha: ['Eid al-Adha', 'Eid'],
    },
  },
  bs: {
    months: ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'august', 'septembar', 'oktobar', 'novembar', 'decembar'],
    weekdays: ['ponedjeljak', 'utorak', 'srijeda', 'četvrtak', 'petak', 'subota', 'nedjelja'],
    weekdaysShort: ['pon', 'uto', 'sri', 'čet', 'pet', 'sub', 'ned'],
    hijriMonths: ['muharrem', 'safer', 'rebiu-l-evvel', 'rebiu-l-ahir', 'džumade-l-ula', 'džumade-l-uhra', 'redžeb', "ša'ban", 'ramazan', 'ševval', "zu-l-ka'de", 'zu-l-hidždže'],
    date: (d, m, y) => `${d}. ${m}${y ? ` ${y}.` : ''}`,
    hijriDate: (d, m, y) => `${d}. ${m} ${y}.`,
    today: 'Danas', tonight: 'Večeras', tomorrow: 'Sutra', tomorrowNight: 'Sutra navečer',
    // 1, 21, 31 … dan; everything else (11 too) dana
    inDays: (n) => `za ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'dan' : 'dana'}`,
    comingUp: 'Uskoro',
    occasions: {
      newYear: ['Nova hidžretska godina', 'Nova godina'], ashura: ['Ašura', 'Ašura'], mawlid: ['Mevlud', 'Mevlud'],
      miraj: ["Lejletu-l-mi'radž", "Mi'radž"], baraah: ['Lejletu-l-berat', 'Berat'], ramadan: ['Početak ramazana', 'Ramazan'],
      qadr: ['Lejletu-l-kadr', 'Kadr'], fitr: ['Ramazanski bajram', 'Bajram'], arafah: ['Dan Arefata', 'Arefat'], adha: ['Kurban-bajram', 'Kurban bajram'],
    },
  },
  sv: {
    months: ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'],
    weekdays: ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'],
    weekdaysShort: ['mån', 'tis', 'ons', 'tor', 'fre', 'lör', 'sön'],
    hijriMonths: ['muharram', 'safar', 'rabi al-awwal', 'rabi al-akhir', 'jumada al-ula', 'jumada al-akhira', 'rajab', 'shaban', 'ramadan', 'shawwal', 'dhul-qada', 'dhul-hijja'],
    date: (d, m, y) => `${d} ${m}${y ? ` ${y}` : ''}`,
    hijriDate: (d, m, y) => `${d} ${m} ${y}`,
    today: 'I dag', tonight: 'I kväll', tomorrow: 'I morgon', tomorrowNight: 'I morgon kväll',
    inDays: (n) => `om ${n} dagar`,
    comingUp: 'Snart',
    occasions: {
      newYear: ['Islamiska nyåret', 'Nyår'], ashura: ['Ashura', 'Ashura'], mawlid: ['Mawlid', 'Mawlid'],
      miraj: ["Isra och Mi'raj", "Mi'raj"], baraah: ["Laylat al-Bara'ah", "Bara'ah"], ramadan: ['Ramadan börjar', 'Ramadan'],
      qadr: ['Laylat al-Qadr', 'Qadr'], fitr: ['Eid al-Fitr', 'Eid'], arafah: ['Arafadagen', 'Arafa'], adha: ['Eid al-Adha', 'Eid'],
    },
  },
  tr: {
    months: ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'],
    weekdays: ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'],
    weekdaysShort: ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'],
    hijriMonths: ['Muharrem', 'Safer', 'Rebiülevvel', 'Rebiülahir', 'Cemaziyelevvel', 'Cemaziyelahir', 'Recep', 'Şaban', 'Ramazan', 'Şevval', 'Zilkade', 'Zilhicce'],
    date: (d, m, y) => `${d} ${m}${y ? ` ${y}` : ''}`,
    hijriDate: (d, m, y) => `${d} ${m} ${y}`,
    today: 'Bugün', tonight: 'Bu akşam', tomorrow: 'Yarın', tomorrowNight: 'Yarın akşam',
    inDays: (n) => `${n} gün sonra`,
    comingUp: 'Yaklaşan günler',
    occasions: {
      newYear: ['Hicri Yılbaşı', 'Yılbaşı'], ashura: ['Aşure Günü', 'Aşure'], mawlid: ['Mevlid-i Nebi', 'Mevlid'],
      miraj: ['Miraç Kandili', 'Miraç'], baraah: ['Berat Kandili', 'Berat'], ramadan: ['Ramazan Başlangıcı', 'Ramazan'],
      qadr: ['Kadir Gecesi', 'Kadir'], fitr: ['Ramazan Bayramı', 'Bayram'], arafah: ['Arefe Günü', 'Arefe'], adha: ['Kurban Bayramı', 'Kurban'],
    },
  },
  de: {
    months: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
    weekdays: ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'],
    weekdaysShort: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'],
    hijriMonths: ['Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Achir', 'Dschumada al-Ula', 'Dschumada al-Achira', 'Radschab', 'Schaban', 'Ramadan', 'Schawwal', 'Dhul-Qada', 'Dhul-Hiddscha'],
    date: (d, m, y) => `${d}. ${m}${y ? ` ${y}` : ''}`,
    hijriDate: (d, m, y) => `${d}. ${m} ${y}`,
    today: 'Heute', tonight: 'Heute Abend', tomorrow: 'Morgen', tomorrowNight: 'Morgen Abend',
    inDays: (n) => `in ${n} Tagen`,
    comingUp: 'Demnächst',
    occasions: {
      newYear: ['Islamisches Neujahr', 'Neujahr'], ashura: ['Aschura', 'Aschura'], mawlid: ['Maulid an-Nabi', 'Maulid'],
      miraj: ["Isra und Mi'radsch", "Mi'radsch"], baraah: ["Laylat al-Bara'a", "Bara'a"], ramadan: ['Ramadanbeginn', 'Ramadan'],
      qadr: ['Laylat al-Qadr', 'Qadr'], fitr: ['Ramadanfest', 'Fest'], arafah: ['Tag von Arafat', 'Arafat'], adha: ['Opferfest', 'Opferfest'],
    },
  },
  fr: {
    months: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
    weekdays: ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'],
    weekdaysShort: ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'],
    hijriMonths: ['mouharram', 'safar', 'rabia al-awal', 'rabia ath-thani', 'joumada al-oula', 'joumada ath-thania', 'rajab', 'chaabane', 'ramadan', 'chawwal', "dhou al-qi'da", 'dhou al-hijja'],
    // French writes the first of the month as "1er"
    date: (d, m, y) => `${d === 1 ? '1er' : d} ${m}${y ? ` ${y}` : ''}`,
    hijriDate: (d, m, y) => `${d === 1 ? '1er' : d} ${m} ${y}`,
    today: "Aujourd'hui", tonight: 'Ce soir', tomorrow: 'Demain', tomorrowNight: 'Demain soir',
    inDays: (n) => `dans ${n} jours`,
    comingUp: 'À venir',
    occasions: {
      newYear: ["Nouvel An de l'Hégire", 'Nouvel An'], ashura: ['Achoura', 'Achoura'], mawlid: ['Mawlid', 'Mawlid'],
      miraj: ["Isra et Mi'raj", "Mi'raj"], baraah: ['Nuit de la mi-chaabane', 'Chaabane'], ramadan: ['Début du ramadan', 'Ramadan'],
      qadr: ['Laylat al-Qadr', 'Qadr'], fitr: ['Aïd al-Fitr', 'Aïd'], arafah: ["Jour d'Arafat", 'Arafat'], adha: ['Aïd al-Adha', 'Aïd'],
    },
  },
  es: {
    months: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
    weekdays: ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'],
    weekdaysShort: ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'],
    hijriMonths: ['muharram', 'safar', 'rabi al-awwal', 'rabi al-thani', 'yumada al-ula', 'yumada al-thani', 'rayab', 'shaabán', 'ramadán', 'shawwal', "dhul qa'da", 'dhul hiyya'],
    date: (d, m, y) => `${d} de ${m}${y ? ` de ${y}` : ''}`,
    hijriDate: (d, m, y) => `${d} de ${m} de ${y}`,
    today: 'Hoy', tonight: 'Esta noche', tomorrow: 'Mañana', tomorrowNight: 'Mañana por la noche',
    inDays: (n) => `en ${n} días`,
    comingUp: 'Próximamente',
    occasions: {
      newYear: ['Año Nuevo islámico', 'Año Nuevo'], ashura: ['Ashura', 'Ashura'], mawlid: ['Mawlid', 'Mawlid'],
      miraj: ['Isra y Miraj', 'Miraj'], baraah: ["Laylat al-Bara'a", "Bara'a"], ramadan: ['Comienzo del ramadán', 'Ramadán'],
      qadr: ['Laylat al-Qadr', 'Qadr'], fitr: ['Eid al-Fitr', 'Eid'], arafah: ['Día de Arafat', 'Arafat'], adha: ['Eid al-Adha', 'Eid'],
    },
  },
  ar: {
    months: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
    weekdays: ['الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'],
    weekdaysShort: ['الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'],
    hijriMonths: ARABIC_HIJRI_MONTHS,
    date: (d, m, y) => `${d} ${m}${y ? ` ${y}` : ''}`,
    hijriDate: (d, m, y) => `${d} ${m} ${y} هـ`,
    today: 'اليوم', tonight: 'الليلة', tomorrow: 'غدًا', tomorrowNight: 'ليلة الغد',
    // 2 يومين، 3–10 أيام، 11 وما فوق يومًا، and back to يوم after each hundred
    inDays: (n) => {
      if (n === 2) return 'بعد يومين';
      const r = n % 100;
      if (r >= 3 && r <= 10) return `بعد ${n} أيام`;
      if (r <= 2) return `بعد ${n} يوم`;
      return `بعد ${n} يومًا`;
    },
    comingUp: 'المناسبات القادمة',
    occasions: {
      newYear: ['رأس السنة الهجرية', 'رأس السنة'], ashura: ['عاشوراء', 'عاشوراء'], mawlid: ['المولد النبوي', 'المولد'],
      miraj: ['الإسراء والمعراج', 'المعراج'], baraah: ['ليلة النصف من شعبان', 'ليلة البراءة'], ramadan: ['بداية رمضان', 'رمضان'],
      qadr: ['ليلة القدر', 'ليلة القدر'], fitr: ['عيد الفطر', 'العيد'], arafah: ['يوم عرفة', 'عرفة'], adha: ['عيد الأضحى', 'العيد'],
    },
  },
  ur: {
    months: ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر'],
    weekdays: ['پیر', 'منگل', 'بدھ', 'جمعرات', 'جمعہ', 'ہفتہ', 'اتوار'],
    weekdaysShort: ['پیر', 'منگل', 'بدھ', 'جمعرات', 'جمعہ', 'ہفتہ', 'اتوار'],
    hijriMonths: ['محرم', 'صفر', 'ربیع الاول', 'ربیع الثانی', 'جمادی الاول', 'جمادی الثانی', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذوالقعدہ', 'ذوالحجہ'],
    date: (d, m, y) => `${d} ${m}${y ? ` ${y}` : ''}`,
    hijriDate: (d, m, y) => `${d} ${m} ${y} ہجری`,
    today: 'آج', tonight: 'آج رات', tomorrow: 'کل', tomorrowNight: 'کل رات',
    inDays: (n) => `${n} دن بعد`,
    comingUp: 'آنے والے دن',
    occasions: {
      newYear: ['اسلامی نیا سال', 'نیا سال'], ashura: ['عاشورہ', 'عاشورہ'], mawlid: ['عید میلاد النبی', 'میلاد النبی'],
      miraj: ['شب معراج', 'شب معراج'], baraah: ['شب برات', 'شب برات'], ramadan: ['رمضان کا آغاز', 'رمضان'],
      qadr: ['شب قدر', 'شب قدر'], fitr: ['عید الفطر', 'عید'], arafah: ['یوم عرفہ', 'عرفہ'], adha: ['عید الاضحیٰ', 'عید'],
    },
  },
};

export function calendarWords(locale: string): CalendarWords {
  return Object.hasOwn(CALENDAR_WORDS, locale) ? CALENDAR_WORDS[locale as SupportedLocale] : CALENDAR_WORDS.en;
}

/** "Today", "Tonight", "Tomorrow", "in 12 days" for an upcoming day. */
export function whenText(words: CalendarWords, days: number, night: boolean): string {
  if (days === 0) return night ? words.tonight : words.today;
  if (days === 1) return night ? words.tomorrowNight : words.tomorrow;
  return words.inDays(days);
}

// --- The grid ---

export interface CalendarDay {
  date: Date;
  isToday: boolean;
  isPast: boolean;
  /** The first of a month, which the grid names so a new month is never a surprise. */
  monthStart: boolean;
  occasions: Occasion[];
}

/**
 * The weeks the slide shows: this week and the ones after it, Monday first.
 * Starting from this week rather than the 1st of the month keeps what is
 * coming on the screen and the weeks already gone off it.
 */
export function calendarWeeks(today: Date, weeks: number, offset = 0): CalendarDay[][] {
  const start = addDays(today, -mondayIndex(today));
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = addDays(start, w * 7 + d);
      return {
        date,
        isToday: sameDay(date, today),
        isPast: date < today && !sameDay(date, today),
        monthStart: date.getDate() === 1,
        occasions: occasionsOn(date, offset),
      };
    })
  );
}

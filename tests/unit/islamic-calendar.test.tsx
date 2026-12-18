import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { IslamicCalendar } from '@/components/display/islamic-calendar';
import { resolveDisplayLocale } from '@/lib/display-locale';
import {
  CALENDAR_WORDS,
  OCCASIONS,
  addDays,
  calendarWeeks,
  calendarWords,
  noon,
  occasionsOn,
  toHijri,
  upcomingOccasions,
  whenText,
} from '@/lib/islamic-calendar';
import type { OccasionKey } from '@/lib/islamic-calendar';
import type { SupportedLocale } from '@/types/locale';

/** Typed as SupportedLocale, so a language added to the app and left out here fails to compile. */
const SUPPORTED_LOCALES: SupportedLocale[] = ['en', 'ar', 'bs', 'sv', 'tr', 'ur', 'de', 'fr', 'es'];

const day = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return noon(y!, m! - 1, d!);
};

/** Umm al-Qura, checked against the published calendar for 1448. */
const KNOWN: [string, OccasionKey][] = [
  ['2026-08-25', 'mawlid'],
  ['2027-01-04', 'miraj'], // the evening before 27 Rajab
  ['2027-01-22', 'baraah'], // the evening before 15 Sha'ban
  ['2027-02-08', 'ramadan'],
  ['2027-03-05', 'qadr'], // the evening before 27 Ramadan
  ['2027-03-09', 'fitr'],
  ['2027-05-15', 'arafah'],
  ['2027-05-16', 'adha'],
  ['2027-06-06', 'newYear'],
  ['2027-06-15', 'ashura'],
];

afterEach(cleanup);

describe('Hijri dates', () => {
  it('reads Umm al-Qura', () => {
    expect(toHijri(day('2027-02-08'))).toEqual({ day: 1, month: 9, year: 1448 });
    expect(toHijri(day('2026-12-18'))).toEqual({ day: 9, month: 7, year: 1448 });
  });

  it.each(KNOWN)('%s is %s', (iso, key) => {
    expect(occasionsOn(day(iso)).map((o) => o.key)).toContain(key);
  });

  it('moves every date by the community offset', () => {
    expect(toHijri(day('2027-02-09'), 1)).toEqual({ day: 1, month: 9, year: 1448 });
    expect(toHijri(day('2027-02-07'), -1)).toEqual({ day: 1, month: 9, year: 1448 });
    expect(occasionsOn(day('2027-02-09'), 1).map((o) => o.key)).toContain('ramadan');
    expect(occasionsOn(day('2027-02-08'), 1)).toEqual([]);
  });

  it('marks each occasion once per Hijri year', () => {
    for (const offset of [-1, 0, 1]) {
      const seen = new Map<string, number>();
      for (let d = day('2025-01-01'); d < day('2031-01-01'); d = addDays(d, 1)) {
        for (const o of occasionsOn(d, offset)) {
          const year = toHijri(o.night ? addDays(d, 1) : d, offset).year;
          const key = `${year} ${o.key}`;
          seen.set(key, (seen.get(key) ?? 0) + 1);
        }
      }
      for (const year of [1447, 1448, 1449, 1450, 1451]) {
        for (const o of OCCASIONS) expect(seen.get(`${year} ${o.key}`), `${year} ${o.key} offset ${offset}`).toBe(1);
      }
    }
  });

  it('lists what is coming, today first', () => {
    const coming = upcomingOccasions(day('2027-05-15'), 3);
    expect(coming.map((o) => [o.key, o.days])).toEqual([
      ['arafah', 0],
      ['adha', 1],
      ['newYear', 22],
    ]);
  });

  it('starts the weeks on this Monday and fades only the days gone', () => {
    const weeks = calendarWeeks(day('2026-12-18'), 5);
    expect(weeks).toHaveLength(5);
    expect(weeks[0]![0]!.date.getDate()).toBe(14);
    expect(weeks[0]!.filter((d) => d.isPast)).toHaveLength(4);
    expect(weeks[0]![4]!.isToday).toBe(true);
    expect(weeks.flat().filter((d) => d.monthStart).map((d) => d.date.getMonth())).toEqual([0]);
  });
});

describe('words', () => {
  it('covers every display language completely', () => {
    for (const locale of SUPPORTED_LOCALES) {
      const w = CALENDAR_WORDS[locale];
      expect(w.months, locale).toHaveLength(12);
      expect(w.hijriMonths, locale).toHaveLength(12);
      expect(w.weekdays, locale).toHaveLength(7);
      expect(w.weekdaysShort, locale).toHaveLength(7);
      for (const o of OCCASIONS) {
        const [full, short] = w.occasions[o.key];
        expect(full.trim(), `${locale} ${o.key}`).not.toBe('');
        expect(short.trim(), `${locale} ${o.key}`).not.toBe('');
      }
      for (const text of [w.today, w.tonight, w.tomorrow, w.tomorrowNight, w.comingUp, w.date(1, 'x', 2027), w.hijriDate(1, 'x', 1448)]) {
        expect(text, locale).not.toMatch(/undefined|NaN|^\s*$/);
      }
    }
  });

  it('counts days as each language does', () => {
    const bs = calendarWords('bs');
    expect([1, 2, 5, 11, 21, 25, 101, 111].map(bs.inDays)).toEqual([
      'za 1 dan', 'za 2 dana', 'za 5 dana', 'za 11 dana', 'za 21 dan', 'za 25 dana', 'za 101 dan', 'za 111 dana',
    ]);
    const ar = calendarWords('ar');
    expect([2, 3, 10, 11, 71, 100, 103].map(ar.inDays)).toEqual([
      'بعد يومين', 'بعد 3 أيام', 'بعد 10 أيام', 'بعد 11 يومًا', 'بعد 71 يومًا', 'بعد 100 يوم', 'بعد 103 أيام',
    ]);
    expect(calendarWords('fr').date(1, 'mars')).toBe('1er mars');
  });

  it('says today, tonight and tomorrow rather than a count', () => {
    const en = calendarWords('en');
    expect(whenText(en, 0, false)).toBe('Today');
    expect(whenText(en, 0, true)).toBe('Tonight');
    expect(whenText(en, 1, true)).toBe('Tomorrow night');
    expect(whenText(en, 12, false)).toBe('in 12 days');
  });

  it('falls back to English for a language it does not know', () => {
    expect(calendarWords('xx')).toBe(CALENDAR_WORDS.en);
    expect(calendarWords('constructor')).toBe(CALENDAR_WORDS.en);
  });
});

describe('IslamicCalendar', () => {
  it.each(SUPPORTED_LOCALES)('renders in %s, both ways up, with no broken text', (locale) => {
    for (const isPortrait of [false, true]) {
      for (const [iso] of KNOWN) {
        const { container, unmount } = render(
          <IslamicCalendar locale={resolveDisplayLocale(locale)} isPortrait={isPortrait} today={day(iso)} />
        );
        const text = container.textContent ?? '';
        expect(text).not.toMatch(/undefined|NaN|null/);
        expect(container.querySelectorAll('[data-day]')).toHaveLength(35);
        unmount();
      }
    }
  });

  it('runs right to left for Arabic and Urdu', () => {
    for (const locale of ['ar', 'ur']) {
      const { container, unmount } = render(<IslamicCalendar locale={resolveDisplayLocale(locale)} isPortrait={false} today={day('2027-03-05')} />);
      expect(container.querySelector('[data-slide]')?.getAttribute('dir')).toBe('rtl');
      unmount();
    }
  });
});

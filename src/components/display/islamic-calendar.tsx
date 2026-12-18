'use client';

import type { CSSProperties } from 'react';
import { isRtlLocale } from '@/lib/display-locale';
import { shrinkToFit } from './parts';
import type { DisplayLocale } from '@/lib/display-locale';
import {
  ARABIC_HIJRI_MONTHS,
  calendarWeeks,
  calendarWords,
  firstUpper,
  hijriAvailable,
  mondayIndex,
  toHijri,
  upcomingOccasions,
  whenText,
} from '@/lib/islamic-calendar';

// The Islamic calendar slide, read from across a prayer hall by someone who
// may not see well. One idea per square: the day's number, and words only
// where a day matters. Three marks in all, none needing a legend:
//   a dark square   today
//   a gold square   an important day, named in it
//   faint numbers   days this week that are already over
//
// The palette is the Ivory theme's: ink on ivory, one gold.

const INK = '#18223A';
const IVORY = '#FAF6EE';
const WALL = '#F2EBDE';
const GOLD = '#B48A2C';
const GOLD_TEXT = '#8A6210';
const GOLD_FILL = '#EFDDAF';
const FADED = 'rgb(24 34 58 / 0.3)';
const SOFT = 'rgb(24 34 58 / 0.62)';
const HAIRLINE = 'max(1px, 0.14cqmin)';

const longestWord = (text: string) => text.split(/\s+/).reduce((a, b) => (b.length > a.length ? b : a), '');

/** Five weeks: this one and the four after it. */
const WEEKS = 5;

export interface IslamicCalendarProps {
  locale: DisplayLocale;
  isPortrait: boolean;
  /** The day to show as today; the real one when left out. */
  today?: Date;
  /** -1, 0 or +1: days to move the Islamic calendar for a community's own takvim. */
  offset?: number;
}

export function IslamicCalendar({ locale, isPortrait, today: given, offset = 0 }: IslamicCalendarProps) {
  // A browser without the Umm al-Qura calendar shows nothing rather than wrong dates.
  if (!hijriAvailable()) return null;

  const lang = locale.locale;
  const words = calendarWords(lang);
  const rtl = isRtlLocale(locale);
  const now = given ?? new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const hijri = toHijri(today, offset);
  const weeks = calendarWeeks(today, WEEKS, offset);
  const coming = upcomingOccasions(today, 3, offset);
  const t = (portrait: string, landscape: string) => (isPortrait ? portrait : landscape);

  const first = weeks[0]![0]!.date;
  const last = weeks[WEEKS - 1]![6]!.date;
  const range =
    first.getMonth() === last.getMonth()
      ? `${words.months[first.getMonth()]} ${first.getFullYear()}`
      : first.getFullYear() === last.getFullYear()
        ? `${words.months[first.getMonth()]} – ${words.months[last.getMonth()]} ${last.getFullYear()}`
        : `${words.months[first.getMonth()]} ${first.getFullYear()} – ${words.months[last.getMonth()]} ${last.getFullYear()}`;

  // --- Today, and what is coming ---

  // Landscape: a column down one side. Portrait: a band across the top, today
  // beside what is coming, so the weeks keep most of the height.
  const todayBlock = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: t('0.6cqw', '1.4cqh'), minWidth: 0 }}>
      <div style={{ fontSize: t('4.4cqw', '4.6cqh'), fontWeight: 600, lineHeight: 1.2 }}>
        {firstUpper(words.weekdays[mondayIndex(today)]!, lang)}
      </div>
      <div style={{ fontSize: t('17cqw', '13cqh'), fontWeight: 700, lineHeight: 1, letterSpacing: rtl ? 0 : '-0.03em' }}>{today.getDate()}</div>
      <div style={{ fontSize: t('4.4cqw', '4.6cqh'), fontWeight: 600, lineHeight: 1.2 }}>
        {firstUpper(`${words.months[today.getMonth()]} ${today.getFullYear()}`, lang)}
      </div>
      <div style={{ fontSize: t('3.8cqw', '4cqh'), fontWeight: 600, lineHeight: 1.3, color: GOLD_FILL, marginTop: t('0.8cqw', '0.6cqh') }}>
        {firstUpper(words.hijriDate(hijri.day, words.hijriMonths[hijri.month - 1]!, hijri.year), lang)}
      </div>
      {!rtl && (
        <div lang="ar" dir="rtl" style={{ fontFamily: 'var(--font-naskh)', fontSize: t('3.6cqw', '3.8cqh'), color: GOLD_FILL, opacity: 0.8, textAlign: 'end', lineHeight: 1.5 }}>
          {hijri.day} {ARABIC_HIJRI_MONTHS[hijri.month - 1]} {hijri.year}
        </div>
      )}
    </div>
  );

  const comingBlock = (
    <div
      style={{
        minWidth: 0,
        ...(isPortrait
          ? { borderInlineStart: `${HAIRLINE} solid ${GOLD}`, paddingInlineStart: '4cqw' }
          : { borderTop: `${HAIRLINE} solid ${GOLD}`, marginTop: '2cqh', paddingTop: '2.4cqh' }),
      }}
    >
      <div style={{ fontSize: t('3.2cqw', '3cqh'), fontWeight: 700, color: GOLD_FILL, marginBottom: t('1.4cqw', '1.6cqh') }}>{words.comingUp}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: t('2cqw', '1.8cqh') }}>
        {coming.map((o) => (
          <div key={`${o.key}-${o.days}`}>
            <div style={{ fontSize: t('4cqw', '3.5cqh'), fontWeight: 700, lineHeight: 1.15 }}>{words.occasions[o.key][0]}</div>
            <div style={{ fontSize: t('3.4cqw', '3cqh'), lineHeight: 1.3, opacity: 0.85 }}>
              {words.date(o.date.getDate(), words.months[o.date.getMonth()]!)} ·{' '}
              <b style={{ color: GOLD_FILL }}>{whenText(words, o.days, o.night)}</b>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const todayPanel = (
    <div
      data-part="today"
      style={{
        background: INK,
        color: IVORY,
        minWidth: 0,
        minHeight: 0,
        overflow: 'hidden',
        ...(isPortrait
          ? { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.25fr)', columnGap: '4cqw', alignItems: 'start', padding: '5cqw 5cqw 4.5cqw' }
          : { display: 'flex', flexDirection: 'column', padding: '5cqh 3cqw' }),
      }}
    >
      {todayBlock}
      {comingBlock}
    </div>
  );

  // --- The weeks ---

  const cell = (day: (typeof weeks)[number][number]) => {
    const occasion = day.occasions[0];
    const name = occasion ? words.occasions[occasion.key][1] : null;
    // Words under the number only where there is something to say: the name
    // of a new month on its 1st, and the day's occasion or else "today".
    const month = day.monthStart ? firstUpper(words.months[day.date.getMonth()]!, lang) : null;
    const mark = name ?? (day.isToday ? words.today : null);
    const labels = [
      month && { text: month, color: day.isToday ? 'rgb(250 246 238 / 0.7)' : SOFT },
      mark && { text: mark, color: day.isToday ? GOLD_FILL : day.isPast ? FADED : GOLD_TEXT },
    ].filter((l): l is { text: string; color: string } => !!l);
    const style: CSSProperties = {
      position: 'relative',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      padding: t('1.2cqw 1.1cqw', '1cqh 0.8cqw'),
      borderRadius: '1cqmin',
      minWidth: 0,
      minHeight: 0,
      overflow: 'hidden',
      background: day.isToday ? INK : occasion ? GOLD_FILL : day.isPast ? 'transparent' : IVORY,
      color: day.isToday ? IVORY : day.isPast ? FADED : INK,
    };
    return (
      <div key={day.date.getTime()} data-day={day.date.getDate()} style={style}>
        <span style={{ fontSize: t('7.4cqw', '6.4cqh'), fontWeight: 700, lineHeight: 1.05, letterSpacing: rtl ? 0 : '-0.02em' }}>
          {day.date.getDate()}
        </span>
        {labels.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {labels.map((l) => (
              <div
                key={l.text}
                data-label
                style={{
                  // Long words shrink rather than break: "Haziran" whole, never "Hazira/n".
                  fontSize: `calc(${t('2.9cqw', '2.7cqh')} * ${shrinkToFit(longestWord(l.text), isPortrait ? 5.4 : 7.2) * (labels.length > 1 ? 0.88 : 1)})`,
                  fontWeight: 700,
                  // Arabic script stands taller, and two lines of it a little closer.
                  lineHeight: rtl ? (labels.length > 1 ? 1.25 : 1.4) : 1.15,
                  color: l.color,
                }}
              >
                {l.text}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const grid = (
    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, padding: t('4cqw 3cqw 3cqw', '4.5cqh 2.6cqw 4cqh') }}>
      <div style={{ fontSize: t('6cqw', '6cqh'), fontWeight: 700, lineHeight: 1.2, letterSpacing: rtl ? 0 : '-0.02em', marginBottom: t('2cqw', '2cqh') }}>
        {firstUpper(range, lang)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '0.8cqmin', marginBottom: '0.8cqmin' }}>
        {words.weekdaysShort.map((d) => (
          <div key={d} style={{ fontSize: t('3cqw', '3cqh'), fontWeight: 700, color: SOFT, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', lineHeight: 1.4 }}>
            {firstUpper(d, lang)}
          </div>
        ))}
      </div>
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
          gridTemplateRows: `repeat(${WEEKS}, minmax(0, 1fr))`,
          gap: '0.8cqmin',
        }}
      >
        {weeks.flat().map(cell)}
      </div>
    </div>
  );

  return (
    <div
      data-slide="islamic-calendar"
      dir={rtl ? 'rtl' : 'ltr'}
      style={{
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: WALL,
        color: INK,
        fontVariantNumeric: 'tabular-nums',
        display: 'grid',
        ...(isPortrait
          ? { gridTemplateRows: 'auto minmax(0, 1fr)' }
          : { gridTemplateColumns: '31% minmax(0, 1fr)', gridTemplateRows: 'minmax(0, 1fr)' }),
      }}
    >
      {todayPanel}
      {grid}
    </div>
  );
}

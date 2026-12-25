import type { PrayerTimesMap } from '@/types/database';

const SWEDEN_TIME_ZONE = 'Europe/Stockholm';
const FEED_URL = 'https://www.sunnicentret.se/wp-json/dpt/v1/prayertime?filter=today';

/** Islamiska Sunni Centret is one mosque in Göteborg; its timetable is for that city. */
export const SUNNI_CENTRET_PLACE = { name: 'Göteborg', latitude: 57.7089, longitude: 11.9746 } as const;

/** One day of the mosque's timetable, as its Daily Prayer Time plugin serves it. */
interface FeedDay {
  d_date?: unknown;
  fajr_begins?: unknown;
  sunrise?: unknown;
  zuhr_begins?: unknown;
  asr_mithl_1?: unknown;
  maghrib_begins?: unknown;
  isha_begins?: unknown;
  tomorrow?: unknown;
}

// The mosque is in Sweden, so "today" is today there: a UTC host is still on
// yesterday's date through the early-morning pre-fajr hours.
function swedishDate(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SWEDEN_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function isFeedDay(value: unknown): value is FeedDay {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// The feed gives "HH:MM:SS". Anything else is refused: a guessed time must not
// reach a display.
function hhmm(cell: unknown): string {
  const match = typeof cell === 'string' ? /^([01]\d|2[0-3]):([0-5]\d)(?::\d{2})?$/.exec(cell.trim()) : null;
  if (!match) throw new Error(`Malformed prayer time: ${JSON.stringify(cell)}`);
  return `${match[1]}:${match[2]}`;
}

export async function fetchSunniCentret(): Promise<PrayerTimesMap> {
  const res = await fetch(FEED_URL, {
    headers: {
      accept: 'application/json',
      'user-agent': 'Mozilla/5.0 (X11; Linux x86_64)',
    },
    next: { revalidate: 3600 },
  });

  if (!res.ok) {
    throw new Error(`Sunni Centret API error: ${res.status}`);
  }

  const data: unknown = await res.json();
  const first: unknown = Array.isArray(data) ? data[0] : data;
  if (!isFeedDay(first)) {
    throw new Error('No prayer times found in response');
  }

  // The answer is cached for an hour and dated by the mosque's server, so
  // around midnight its "today" can be yesterday; its "tomorrow" is then ours.
  const today = swedishDate(new Date());
  const day = [first, first.tomorrow].filter(isFeedDay).find((d) => d.d_date === today);
  if (!day) {
    throw new Error(`No prayer times found for ${today}`);
  }

  return {
    fajr: hhmm(day.fajr_begins),
    sunrise: hhmm(day.sunrise),
    dhuhr: hhmm(day.zuhr_begins),
    // The earlier asr, as every other source here shows by default.
    asr: hhmm(day.asr_mithl_1),
    maghrib: hhmm(day.maghrib_begins),
    isha: hhmm(day.isha_begins),
  };
}

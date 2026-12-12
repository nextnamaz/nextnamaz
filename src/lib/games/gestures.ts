/**
 * When the games may open on a touchscreen TV, and the triple tap that
 * switches between them and the prayer times.
 */

/** A finger down and up within this, without travelling, is a tap. */
export const TAP_MAX_MS = 350;
export const TAP_SLOP_PX = 20;
/** Each tap of a triple tap follows the last within this... */
export const TRIPLE_TAP_GAP_MS = 500;
/** ...and lands this close to the first, so three taps across a game don't count. */
export const TRIPLE_TAP_RADIUS_PX = 120;

/** No game in the last minutes before a prayer: the room needs the times. */
export const GAMES_PRAYER_MARGIN_MIN = 10;
/** Back to the prayer times after this long without a touch. */
export const GAMES_IDLE_MS = 45_000;

export interface TapPoint {
  x: number;
  y: number;
  /** Milliseconds, any clock that only moves forward (event.timeStamp). */
  t: number;
}

/**
 * The taps so far in a possible triple tap, with this one added. A tap too
 * late or too far from the first starts a new run. Three in the list means a
 * triple tap.
 */
export function nextTaps(previous: readonly TapPoint[], tap: TapPoint): TapPoint[] {
  const first = previous[0];
  const last = previous[previous.length - 1];
  if (
    !first ||
    !last ||
    previous.length >= 3 ||
    tap.t - last.t > TRIPLE_TAP_GAP_MS ||
    Math.hypot(tap.x - first.x, tap.y - first.y) > TRIPLE_TAP_RADIUS_PX
  ) {
    return [tap];
  }
  return [...previous, tap];
}

/** Whole minutes from now until an "HH:MM" time today, or tomorrow once it has passed. */
export function minutesUntil(time: string, now: Date): number | null {
  const [hours = NaN, minutes = NaN] = time.split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return (((hours * 60 + minutes - nowMinutes) % 1440) + 1440) % 1440;
}

export interface PrayerMoment {
  /** Minutes until the next prayer begins, null when unknown. */
  minutesToNext: number | null;
  /** A prayer has just begun, or its congregation is about to stand, or the screen is dark for it. */
  prayerUnderway: boolean;
}

export function gamesAllowed({ minutesToNext, prayerUnderway }: PrayerMoment): boolean {
  if (prayerUnderway) return false;
  return minutesToNext === null || minutesToNext > GAMES_PRAYER_MARGIN_MIN;
}

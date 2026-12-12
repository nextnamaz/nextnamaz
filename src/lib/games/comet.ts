/**
 * Comet: a snake-style game for touchscreen TVs. A comet flies across a night
 * sky that wraps at the edges, collects stars and grows a longer tail with
 * each one. Flying into its own tail ends the game.
 *
 * Plain functions over plain data, so the rules are tested without a screen
 * and the canvas only draws whatever state it is handed.
 */

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Cell {
  readonly x: number;
  readonly y: number;
}

export interface CometState {
  readonly cols: number;
  readonly rows: number;
  /** Head first. */
  readonly body: readonly Cell[];
  /** The way the last step went. */
  readonly heading: Direction;
  /** Turns asked for and not yet taken, one per step, so two quick swipes both count. */
  readonly queued: readonly Direction[];
  /** Null once the sky is full and there is nowhere left to put one. */
  readonly star: Cell | null;
  readonly score: number;
  readonly over: boolean;
}

/** Returns a number in [0, 1), like Math.random. Passed in so tests can fix it. */
export type Random = () => number;

export const START_LENGTH = 3;
/** Turns waiting beyond this are dropped: a burst of swipes shouldn't steer for seconds. */
const MAX_QUEUED = 2;

const MOVE: Record<Direction, Cell> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITE: Record<Direction, Direction> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

function sameCell(a: Cell, b: Cell): boolean {
  return a.x === b.x && a.y === b.y;
}

/** A random free cell, or null when the comet fills the whole sky. */
export function placeStar(cols: number, rows: number, body: readonly Cell[], random: Random): Cell | null {
  const taken = new Set(body.map((c) => c.y * cols + c.x));
  const free = cols * rows - taken.size;
  if (free <= 0) return null;
  let n = Math.min(free - 1, Math.floor(random() * free));
  for (let i = 0; i < cols * rows; i++) {
    if (taken.has(i)) continue;
    if (n === 0) return { x: i % cols, y: Math.floor(i / cols) };
    n--;
  }
  return null;
}

export function newGame(cols: number, rows: number, random: Random = Math.random): CometState {
  const x = Math.floor(cols / 2);
  const y = Math.floor(rows / 2);
  const body = Array.from({ length: START_LENGTH }, (_, i) => ({ x: x - i, y }));
  return {
    cols,
    rows,
    body,
    heading: 'right',
    queued: [],
    star: placeStar(cols, rows, body, random),
    score: 0,
    over: false,
  };
}

/** Asks for a turn. Turning back on itself or repeating the last turn is ignored. */
export function turn(state: CometState, direction: Direction): CometState {
  if (state.over || state.queued.length >= MAX_QUEUED) return state;
  const last = state.queued[state.queued.length - 1] ?? state.heading;
  if (direction === last || direction === OPPOSITE[last]) return state;
  return { ...state, queued: [...state.queued, direction] };
}

/** Moves the comet one cell. */
export function step(state: CometState, random: Random = Math.random): CometState {
  if (state.over) return state;
  const [next, ...queued] = state.queued;
  const heading = next ?? state.heading;
  const head = state.body[0];
  if (!head) return { ...state, over: true };
  const moved = {
    x: (head.x + MOVE[heading].x + state.cols) % state.cols,
    y: (head.y + MOVE[heading].y + state.rows) % state.rows,
  };
  const eats = state.star !== null && sameCell(moved, state.star);
  // The tail moves out of the way this step, unless the comet grows.
  const kept = eats ? state.body : state.body.slice(0, -1);
  if (kept.some((c) => sameCell(c, moved))) return { ...state, heading, queued, over: true };
  const body = [moved, ...kept];
  if (!eats) return { ...state, body, heading, queued };
  const star = placeStar(state.cols, state.rows, body, random);
  return { ...state, body, heading, queued, star, score: state.score + 1, over: star === null };
}

/** Milliseconds between steps: about 6 a second at first, up to about 13. */
export function stepInterval(score: number): number {
  return Math.max(75, 160 - score * 4);
}

/** A finger that travelled at least minPx, as a direction; null for a tap. */
export function directionFromSwipe(dx: number, dy: number, minPx: number): Direction | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < minPx) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}

/**
 * A tap turns the comet towards the side of it that was tapped: above or below
 * while it flies sideways, left or right while it flies up or down.
 */
export function directionFromTap(head: { x: number; y: number }, tap: { x: number; y: number }, heading: Direction): Direction {
  if (heading === 'left' || heading === 'right') return tap.y < head.y ? 'up' : 'down';
  return tap.x < head.x ? 'left' : 'right';
}

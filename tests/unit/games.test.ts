import { describe, expect, it } from 'vitest';
import {
  directionFromSwipe,
  directionFromTap,
  newGame,
  placeStar,
  step,
  stepInterval,
  turn,
} from '@/lib/games/comet';
import type { CometState } from '@/lib/games/comet';
import { gamesAllowed, minutesUntil, nextTaps } from '@/lib/games/gestures';
import type { TapPoint } from '@/lib/games/gestures';

/** Always the first free cell. */
const first = () => 0;

function game(overrides: Partial<CometState> = {}): CometState {
  return { ...newGame(10, 6, first), ...overrides };
}

describe('Comet', () => {
  it('starts in the middle, three cells long, flying right, with a star on a free cell', () => {
    const g = newGame(10, 6, first);
    expect(g.body).toEqual([
      { x: 5, y: 3 },
      { x: 4, y: 3 },
      { x: 3, y: 3 },
    ]);
    expect(g.heading).toBe('right');
    expect(g.star).toEqual({ x: 0, y: 0 });
    expect(g.score).toBe(0);
    expect(g.over).toBe(false);
  });

  it('moves one cell a step and keeps its length', () => {
    const g = step(game());
    expect(g.body).toEqual([
      { x: 6, y: 3 },
      { x: 5, y: 3 },
      { x: 4, y: 3 },
    ]);
  });

  it('wraps round the edges of the sky', () => {
    const g = step(game({ body: [{ x: 9, y: 0 }, { x: 8, y: 0 }, { x: 7, y: 0 }], star: { x: 5, y: 5 } }));
    expect(g.body[0]).toEqual({ x: 0, y: 0 });
    const up = step(game({ body: [{ x: 2, y: 0 }, { x: 2, y: 1 }, { x: 2, y: 2 }], heading: 'up', star: { x: 5, y: 5 } }));
    expect(up.body[0]).toEqual({ x: 2, y: 5 });
  });

  it('grows and scores on a star, and puts a new star on a free cell', () => {
    const g = step(game({ star: { x: 6, y: 3 } }), first);
    expect(g.score).toBe(1);
    expect(g.body).toHaveLength(4);
    expect(g.star).toEqual({ x: 0, y: 0 });
    expect(g.body.some((c) => c.x === g.star?.x && c.y === g.star?.y)).toBe(false);
  });

  it('takes queued turns one per step', () => {
    let g = turn(turn(game(), 'down'), 'left');
    expect(g.queued).toEqual(['down', 'left']);
    g = step(g);
    expect(g.heading).toBe('down');
    expect(g.body[0]).toEqual({ x: 5, y: 4 });
    g = step(g);
    expect(g.heading).toBe('left');
    expect(g.body[0]).toEqual({ x: 4, y: 4 });
  });

  it('ignores turning straight back, repeating a turn, and a third queued turn', () => {
    const g = game();
    expect(turn(g, 'left')).toBe(g);
    expect(turn(g, 'right')).toBe(g);
    const two = turn(turn(g, 'up'), 'left');
    expect(turn(two, 'down')).toBe(two);
    expect(turn(turn(g, 'up'), 'down').queued).toEqual(['up']);
  });

  it('ends when the comet flies into its tail', () => {
    // A long comet curled so that turning down, left and up meets its own body.
    const body = [
      { x: 5, y: 2 },
      { x: 4, y: 2 },
      { x: 3, y: 2 },
      { x: 3, y: 3 },
      { x: 4, y: 3 },
      { x: 5, y: 3 },
      { x: 6, y: 3 },
    ];
    const g = step(game({ body, heading: 'right', queued: ['down'], star: { x: 0, y: 0 } }));
    expect(g.over).toBe(true);
    expect(step(g)).toBe(g);
    expect(turn(g, 'up')).toBe(g);
  });

  it('can follow its own tail, which moves out of the way', () => {
    // Head right behind the tail tip in a tight loop of four.
    const body = [
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 2, y: 2 },
      { x: 1, y: 2 },
    ];
    const g = step(game({ body, heading: 'up', star: { x: 8, y: 5 } }));
    // Flying up from (1,1) reaches (1,0): free.
    expect(g.over).toBe(false);
    const loop = step(game({ body, heading: 'down', star: { x: 8, y: 5 } }));
    // Flying down from (1,1) reaches (1,2), where the tail tip was a moment ago.
    expect(loop.over).toBe(false);
    expect(loop.body[0]).toEqual({ x: 1, y: 2 });
  });

  it('has no star to place once the sky is full', () => {
    const body = Array.from({ length: 4 }, (_, i) => ({ x: i % 2, y: Math.floor(i / 2) }));
    expect(placeStar(2, 2, body, first)).toBeNull();
    expect(placeStar(2, 2, body.slice(1), () => 0.99)).toEqual({ x: 0, y: 0 });
  });

  it('speeds up with the score, to a limit', () => {
    expect(stepInterval(0)).toBe(160);
    expect(stepInterval(10)).toBe(120);
    expect(stepInterval(500)).toBe(75);
  });

  it('reads swipes and taps as directions', () => {
    expect(directionFromSwipe(5, 3, 30)).toBeNull();
    expect(directionFromSwipe(60, 10, 30)).toBe('right');
    expect(directionFromSwipe(-60, 10, 30)).toBe('left');
    expect(directionFromSwipe(10, -45, 30)).toBe('up');
    expect(directionFromSwipe(10, 45, 30)).toBe('down');
    const head = { x: 100, y: 100 };
    expect(directionFromTap(head, { x: 500, y: 20 }, 'right')).toBe('up');
    expect(directionFromTap(head, { x: 500, y: 300 }, 'left')).toBe('down');
    expect(directionFromTap(head, { x: 20, y: 500 }, 'up')).toBe('left');
    expect(directionFromTap(head, { x: 300, y: 5 }, 'down')).toBe('right');
  });
});

describe('triple tap', () => {
  const tap = (x: number, y: number, t: number): TapPoint => ({ x, y, t });
  const run = (taps: TapPoint[]) => taps.reduce<TapPoint[]>((acc, t) => nextTaps(acc, t), []);

  it('counts three quick taps in one spot', () => {
    expect(run([tap(400, 300, 0), tap(410, 305, 300), tap(395, 290, 650)])).toHaveLength(3);
  });

  it('starts over after a slow tap', () => {
    expect(run([tap(400, 300, 0), tap(400, 300, 300), tap(400, 300, 900)])).toHaveLength(1);
  });

  it('starts over when a tap lands far from the first', () => {
    expect(run([tap(100, 100, 0), tap(110, 100, 200), tap(600, 400, 400)])).toHaveLength(1);
  });

  it('starts a new run after a triple tap', () => {
    const three = run([tap(400, 300, 0), tap(400, 300, 200), tap(400, 300, 400)]);
    expect(nextTaps(three, tap(400, 300, 600))).toHaveLength(1);
  });
});

describe('when games may open', () => {
  const at = (h: number, m: number) => new Date(2026, 11, 12, h, m, 30);

  it('counts minutes to a prayer later today or tomorrow', () => {
    expect(minutesUntil('18:00', at(17, 45))).toBe(15);
    expect(minutesUntil('06:30', at(23, 0))).toBe(450);
    expect(minutesUntil('bad', at(12, 0))).toBeNull();
  });

  it('keeps games away from the last ten minutes before a prayer and while one is underway', () => {
    expect(gamesAllowed({ minutesToNext: 45, prayerUnderway: false })).toBe(true);
    expect(gamesAllowed({ minutesToNext: 11, prayerUnderway: false })).toBe(true);
    expect(gamesAllowed({ minutesToNext: 10, prayerUnderway: false })).toBe(false);
    expect(gamesAllowed({ minutesToNext: 3, prayerUnderway: false })).toBe(false);
    expect(gamesAllowed({ minutesToNext: 300, prayerUnderway: true })).toBe(false);
    expect(gamesAllowed({ minutesToNext: null, prayerUnderway: false })).toBe(true);
  });
});

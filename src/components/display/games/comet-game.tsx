'use client';

import { useEffect, useRef } from 'react';
import {
  directionFromSwipe,
  directionFromTap,
  newGame,
  step,
  stepInterval,
  turn,
} from '@/lib/games/comet';
import type { CometState, Direction } from '@/lib/games/comet';

/** Cells across the sky on any screen: about a fingertip each on a 7" panel. */
const COLS = 24;
/** A finger that travels this far is a swipe; less is a tap. */
const SWIPE_PX = 30;
/** After a crash, taps wait this long before starting again, so the tap that
 *  was meant to steer doesn't throw away the score screen. */
const RESTART_DELAY_MS = 900;
const BEST_KEY = 'nn-game-comet-best';

const SKY = '#050816';
const STAR = '#fbbf24';
const TAIL_RGB = '125, 211, 252';
const HEAD = '#f0f9ff';
const INK = 'rgba(255, 255, 255, 0.88)';

const KEYS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

type Phase = 'ready' | 'playing' | 'over';

function readBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveBest(score: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(score));
  } catch {
    // storage unavailable: the best score just isn't kept
  }
}

function starShape(ctx: CanvasRenderingContext2D, cx: number, cy: number, outer: number): void {
  const inner = outer * 0.45;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  ctx.closePath();
}

function circle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
}

/** The night sky behind the game, painted once per size and copied each frame. */
function paintSky(width: number, height: number, dpr: number): HTMLCanvasElement {
  const sky = document.createElement('canvas');
  sky.width = Math.round(width * dpr);
  sky.height = Math.round(height * dpr);
  const ctx = sky.getContext('2d');
  if (!ctx) return sky;
  ctx.scale(dpr, dpr);
  ctx.fillStyle = SKY;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(255, 255, 255, ${0.08 + Math.random() * 0.3})`;
    circle(ctx, Math.random() * width, Math.random() * height, 0.6 + Math.random() * 1.2);
    ctx.fill();
  }
  return sky;
}

/**
 * Comet, on a canvas. It draws only when something changes (each step, about
 * 6 to 13 times a second), never on every frame, so a Raspberry Pi stays cool.
 * Steering: swipe the way to go, or tap on the side of the comet to turn to.
 */
export function CometGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    let width = 0;
    let height = 0;
    let cell = 0;
    let rows = 0;
    let left = 0;
    let top = 0;
    let sky: HTMLCanvasElement | null = null;
    let game: CometState = newGame(COLS, 8);
    let phase: Phase = 'ready';
    let overAt = 0;
    let best = readBest();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let finger: { id: number; x: number; y: number; swiped: boolean } | null = null;

    const center = (x: number, y: number) => ({
      x: left + (x + 0.5) * cell,
      y: top + (y + 0.5) * cell,
    });

    const text = (value: string, x: number, y: number, size: number, align: CanvasTextAlign) => {
      ctx.font = `600 ${Math.round(size)}px system-ui, sans-serif`;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = INK;
      ctx.fillText(value, x, y);
    };

    const playButton = (cx: number, cy: number, r: number) => {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      circle(ctx, cx, cy, r);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = Math.max(2, r * 0.06);
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.3, cy - r * 0.45);
      ctx.lineTo(cx + r * 0.5, cy);
      ctx.lineTo(cx - r * 0.3, cy + r * 0.45);
      ctx.closePath();
      ctx.fill();
    };

    const bestLine = (cx: number, cy: number, size: number) => {
      ctx.fillStyle = STAR;
      starShape(ctx, cx - size * 0.9, cy, size * 0.5);
      ctx.fill();
      text(String(best), cx - size * 0.2, cy, size, 'left');
    };

    const draw = () => {
      if (sky) ctx.drawImage(sky, 0, 0, width, height);
      else {
        ctx.fillStyle = SKY;
        ctx.fillRect(0, 0, width, height);
      }

      if (game.star) {
        const s = center(game.star.x, game.star.y);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.18)';
        circle(ctx, s.x, s.y, cell * 0.55);
        ctx.fill();
        ctx.fillStyle = STAR;
        starShape(ctx, s.x, s.y, cell * 0.42);
        ctx.fill();
      }

      // Tail first, fading and thinning towards the end, then the head on top.
      const n = game.body.length;
      game.body.forEach((part, i) => {
        if (i === 0) return;
        const c = center(part.x, part.y);
        const near = 1 - i / n;
        ctx.fillStyle = `rgba(${TAIL_RGB}, ${0.2 + 0.65 * near})`;
        circle(ctx, c.x, c.y, cell * (0.16 + 0.26 * near));
        ctx.fill();
      });
      const head = game.body[0];
      if (head) {
        const h = center(head.x, head.y);
        ctx.fillStyle = `rgba(${TAIL_RGB}, 0.28)`;
        circle(ctx, h.x, h.y, cell * 0.62);
        ctx.fill();
        ctx.fillStyle = game.over ? '#fca5a5' : HEAD;
        circle(ctx, h.x, h.y, cell * 0.42);
        ctx.fill();
      }

      if (phase === 'playing') {
        text(String(game.score), left + cell * 0.5, top + cell * 0.7, cell * 0.9, 'left');
        return;
      }

      // Ready and game over: dim the sky and show the score and a play button.
      ctx.fillStyle = 'rgba(5, 8, 22, 0.6)';
      ctx.fillRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height / 2;
      if (phase === 'ready') {
        playButton(cx, cy - cell * 0.6, cell * 2.2);
        if (best > 0) bestLine(cx, cy + cell * 2.6, cell * 0.9);
        return;
      }
      text(String(game.score), cx, cy - cell * 1.6, cell * 3, 'center');
      bestLine(cx, cy + cell * 0.6, cell * 0.9);
      if (performance.now() - overAt >= RESTART_DELAY_MS) playButton(cx, cy + cell * 3, cell * 1.3);
    };

    const tick = () => {
      game = step(game);
      if (game.over) {
        phase = 'over';
        overAt = performance.now();
        if (game.score > best) {
          best = game.score;
          saveBest(best);
        }
        draw();
        // Once more when the play button may be tapped.
        timer = setTimeout(draw, RESTART_DELAY_MS);
        return;
      }
      draw();
      timer = setTimeout(tick, stepInterval(game.score));
    };

    const start = () => {
      if (timer) clearTimeout(timer);
      game = newGame(COLS, rows);
      phase = 'playing';
      draw();
      timer = setTimeout(tick, stepInterval(0));
    };

    // The canvas's own size, not the window's: on a TV turned on its side the
    // layer is rotated. A new size starts over from the play button.
    const layout = () => {
      if (timer) clearTimeout(timer);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (width === 0 || height === 0) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cell = Math.max(8, Math.floor(width / COLS));
      rows = Math.max(6, Math.floor(height / cell));
      left = Math.floor((width - cell * COLS) / 2);
      top = Math.floor((height - cell * rows) / 2);
      sky = paintSky(width, height, dpr);
      game = newGame(COLS, rows);
      phase = 'ready';
      draw();
    };

    const steer = (direction: Direction) => {
      if (phase === 'playing') game = turn(game, direction);
    };

    // offsetX/Y are in the canvas's own (unrotated) coordinates.
    const onDown = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      canvas.setPointerCapture(e.pointerId);
      finger = { id: e.pointerId, x: e.offsetX, y: e.offsetY, swiped: false };
    };
    const onMove = (e: PointerEvent) => {
      if (!finger || e.pointerId !== finger.id) return;
      const direction = directionFromSwipe(e.offsetX - finger.x, e.offsetY - finger.y, SWIPE_PX);
      if (!direction) return;
      steer(direction);
      // Measure the next swipe from here, so one finger can make an L.
      finger = { id: finger.id, x: e.offsetX, y: e.offsetY, swiped: true };
    };
    const onUp = (e: PointerEvent) => {
      if (!finger || e.pointerId !== finger.id) return;
      const swiped = finger.swiped;
      finger = null;
      if (swiped) return;
      if (phase !== 'playing') {
        if (phase === 'ready' || performance.now() - overAt >= RESTART_DELAY_MS) start();
        return;
      }
      const head = game.body[0];
      if (head) steer(directionFromTap(center(head.x, head.y), { x: e.offsetX, y: e.offsetY }, game.heading));
    };
    const onCancel = () => {
      finger = null;
    };
    const onKey = (e: KeyboardEvent) => {
      const direction = KEYS[e.key];
      if (direction && phase === 'playing') {
        e.preventDefault();
        steer(direction);
      } else if ((direction || e.key === ' ' || e.key === 'Enter') && phase !== 'playing') {
        e.preventDefault();
        if (phase === 'ready' || performance.now() - overAt >= RESTART_DELAY_MS) start();
      }
    };

    const resize = new ResizeObserver(layout);
    resize.observe(canvas);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    return () => {
      if (timer) clearTimeout(timer);
      resize.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  return <canvas ref={canvasRef} data-game="comet" className="block h-full w-full touch-none" />;
}

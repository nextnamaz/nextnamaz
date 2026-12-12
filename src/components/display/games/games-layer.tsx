'use client';

import type { ComponentType } from 'react';
import { X } from 'lucide-react';
import { CometGame } from './comet-game';

export interface GameDefinition {
  id: string;
  Component: ComponentType;
}

/**
 * The games a triple tap opens. With one, it starts straight away; a second
 * one is the moment to show a menu (or pick one at random) here.
 */
export const GAMES: readonly [GameDefinition, ...GameDefinition[]] = [{ id: 'comet', Component: CometGame }];

interface GamesLayerProps {
  /** Back to the prayer times. */
  onExit: () => void;
}

/**
 * Full screen over the display while a game is open. Loaded only on a TV
 * with games switched on, so other screens never download any of it.
 */
export function GamesLayer({ onExit }: GamesLayerProps) {
  const Game = GAMES[0].Component;
  return (
    <div data-games="open" dir="ltr" className="absolute inset-0 z-60 select-none" style={{ background: '#050816' }}>
      <Game />
      <button
        type="button"
        aria-label="Back to the prayer times"
        onClick={onExit}
        className="absolute flex items-center justify-center rounded-full bg-white/10 text-white/80 ring-1 ring-white/25 active:bg-white/25"
        style={{
          top: '2.5vmin',
          right: '2.5vmin',
          width: 'clamp(44px, 9vmin, 120px)',
          height: 'clamp(44px, 9vmin, 120px)',
        }}
      >
        <X style={{ width: '55%', height: '55%' }} />
      </button>
    </div>
  );
}

export default GamesLayer;

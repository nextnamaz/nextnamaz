'use client';

import { Component } from 'react';
import type { ReactNode } from 'react';

interface GamesBoundaryProps {
  onError: () => void;
  children: ReactNode;
}

interface GamesBoundaryState {
  failed: boolean;
}

/**
 * A game that throws, or whose code can't be fetched while the TV is offline,
 * closes back to the prayer times instead of taking the display down with it.
 */
export class GamesBoundary extends Component<GamesBoundaryProps, GamesBoundaryState> {
  override state: GamesBoundaryState = { failed: false };

  static getDerivedStateFromError(): GamesBoundaryState {
    return { failed: true };
  }

  override componentDidCatch(): void {
    this.props.onError();
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

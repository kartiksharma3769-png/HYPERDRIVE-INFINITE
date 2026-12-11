import type { PlayMode } from '../types/game';

/** Only active flight can accept new held keys, touch steering, nitro or tilt. */
export function acceptsFlightInput(mode: PlayMode): boolean {
  return mode === 'PLAYING';
}

export function clampAnalogSteer(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-1.25, Math.min(1.25, value));
}

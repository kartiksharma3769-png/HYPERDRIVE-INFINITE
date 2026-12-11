import { getThreatLevel } from './difficulty';

/** Three navigable lanes; a blockade occupies exactly two and always leaves one clear. */
export const BLOCKADE_LANES = [-5.5, 0, 5.5] as const;

/**
 * Rare at threat level 4, more frequent later. Null means spawn a normal single hazard.
 * Both randomness inputs are injected for deterministic tests.
 */
export function selectBlockadeLanes(distance: number, patternRoll: number, gapRoll: number): number[] | null {
  if (![patternRoll, gapRoll].every((n) => Number.isFinite(n) && n >= 0 && n < 1)) {
    throw new RangeError('Pattern rolls must be within [0, 1).');
  }
  const threat = getThreatLevel(distance);
  if (threat < 4) return null;
  const probability = Math.min(0.3, 0.18 + (threat - 4) * 0.03);
  if (patternRoll >= probability) return null;
  const safeLaneIndex = Math.floor(gapRoll * BLOCKADE_LANES.length);
  return BLOCKADE_LANES.filter((_, index) => index !== safeLaneIndex);
}

/** Deterministic, testable difficulty progression for infinite flight. */
export type HazardType = 'HURDLE' | 'PILLAR' | 'CRUSHER' | 'GATE' | 'MINE' | 'DRONE';

const EARLY_HAZARDS: readonly HazardType[] = ['HURDLE', 'PILLAR'];
const MID_HAZARDS: readonly HazardType[] = ['HURDLE', 'PILLAR', 'CRUSHER', 'GATE'];
const LATE_HAZARDS: readonly HazardType[] = ['HURDLE', 'PILLAR', 'CRUSHER', 'GATE', 'MINE', 'DRONE'];

export function getThreatLevel(distance: number): number {
  if (!Number.isFinite(distance)) return 1;
  return Math.min(8, 1 + Math.floor(Math.max(0, distance) / 600));
}

export function getObstacleSpacing(distance: number): number {
  // Relaxed start, capped density to preserve readable reaction windows.
  return Math.max(28, 56 - (getThreatLevel(distance) - 1) * 4);
}

export function pickHazardType(distance: number, roll: number): HazardType {
  if (!Number.isFinite(roll) || roll < 0 || roll >= 1) {
    throw new RangeError('Obstacle roll must be in [0, 1).');
  }
  const level = getThreatLevel(distance);
  const available = level >= 4 ? LATE_HAZARDS : level >= 2 ? MID_HAZARDS : EARLY_HAZARDS;
  return available[Math.floor(roll * available.length)];
}

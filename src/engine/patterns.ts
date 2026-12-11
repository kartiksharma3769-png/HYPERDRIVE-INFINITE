import { getThreatLevel, pickHazardType, type HazardType } from './difficulty';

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

/**
 * Multi-row-aware patterns: exactly one guaranteed clear lane remains.
 * A double barrier is followed by a single hazard preserving the prior safe
 * lane so the player gets extra longitudinal distance before the next switch.
 */
export interface HazardSpawn {
  x: number;
  type: HazardType;
}
export interface HazardFormation {
  kind: 'SINGLE' | 'TWIN_PILLARS' | 'MIXED_BLOCKADE';
  safeLaneIndex: number;
  hazards: HazardSpawn[];
}

export function chooseHazardFormation(
  distance: number,
  previousSafeLaneIndex: number,
  previousWasDouble: boolean,
  patternRoll: number,
  safeRoll: number,
  typeRoll: number,
  placementRoll: number,
): HazardFormation {
  const rolls = [patternRoll, safeRoll, typeRoll, placementRoll];
  if (!rolls.every((n) => Number.isFinite(n) && n >= 0 && n < 1)) {
    throw new RangeError('Formation rolls must be finite in [0, 1).');
  }
  if (!Number.isInteger(previousSafeLaneIndex) ||
      previousSafeLaneIndex < 0 || previousSafeLaneIndex >= BLOCKADE_LANES.length) {
    throw new RangeError('Previous safe lane must be a valid lane index.');
  }

  const reachable = [0, 1, 2].filter((index) => Math.abs(index - previousSafeLaneIndex) <= 1);
  const safeLaneIndex = previousWasDouble
    ? previousSafeLaneIndex
    : reachable[Math.floor(safeRoll * reachable.length)];
  const otherIndices = [0, 1, 2].filter((index) => index !== safeLaneIndex);
  const threat = getThreatLevel(distance);
  const multiChance = Math.min(0.3, 0.15 + Math.max(0, threat - 4) * 0.03);
  const spawnDouble = threat >= 4 && !previousWasDouble && patternRoll < multiChance;

  if (spawnDouble) {
    const kind = typeRoll < 0.5 ? 'TWIN_PILLARS' : 'MIXED_BLOCKADE';
    return {
      kind,
      safeLaneIndex,
      hazards: otherIndices.map((laneIndex, index) => ({
        x: BLOCKADE_LANES[laneIndex],
        // Both hazards stay in their fixed lane. Moving crushers and drones
        // aren't allowed in a two-lane roadblock.
        type: kind === 'TWIN_PILLARS' ? 'PILLAR' : (index === 0 ? 'GATE' : 'MINE'),
      })),
    };
  }

  const obstacleIndex = otherIndices[Math.floor(placementRoll * otherIndices.length)];
  return {
    kind: 'SINGLE',
    safeLaneIndex,
    hazards: [{
      x: BLOCKADE_LANES[obstacleIndex],
      type: pickHazardType(distance, typeRoll),
    }],
  };
}

// Proactive advisory for double blockades; lanes are fixed left/center/right.
export function describeClearLane(safeLaneIndex: number): string {
  switch (safeLaneIndex) {
    case 0: return 'LEFT';
    case 1: return 'CENTER';
    case 2: return 'RIGHT';
    default: throw new RangeError('Invalid clear lane');
  }
}

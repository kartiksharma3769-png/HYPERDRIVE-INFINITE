/** Collision proximity against an obstacle swept through the player's fixed-Z zone. */
export interface SweptProximityInput {
  previousZ: number;
  currentZ: number;
  previousObstacleX: number;
  currentObstacleX: number;
  previousShipX: number;
  currentShipX: number;
  halfDepth: number;
}

export interface SweptProximity {
  minHorizontalGap: number;
  closestTime: number;
}

/**
 * Returns the minimum lateral separation *during* the interval that a hazard
 * overlaps the ship's depth zone. This catches fast crossings and moving hazards
 * even when both end the frame outside each other's final horizontal positions.
 */
export function sweptZoneProximity(input: SweptProximityInput): SweptProximity | null {
  const {
    previousZ, currentZ,
    previousObstacleX, currentObstacleX,
    previousShipX, currentShipX, halfDepth,
  } = input;

  if (![previousZ, currentZ, previousObstacleX, currentObstacleX, previousShipX, currentShipX, halfDepth]
    .every(Number.isFinite) || halfDepth < 0) return null;

  const dz = currentZ - previousZ;
  let t0 = 0;
  let t1 = 1;
  if (Math.abs(dz) < 1e-8) {
    if (Math.abs(previousZ) > halfDepth) return null;
  } else {
    const tEnter = (-halfDepth - previousZ) / dz;
    const tLeave = (halfDepth - previousZ) / dz;
    t0 = Math.max(0, Math.min(tEnter, tLeave));
    t1 = Math.min(1, Math.max(tEnter, tLeave));
    if (t0 > t1) return null;
  }

  const initialGap = previousObstacleX - previousShipX;
  const endGap = currentObstacleX - currentShipX;
  const slope = endGap - initialGap;
  const closestTime = Math.abs(slope) > 1e-8
    ? Math.max(t0, Math.min(t1, -initialGap / slope))
    : t0;
  return {
    minHorizontalGap: Math.abs(initialGap + slope * closestTime),
    closestTime,
  };
}

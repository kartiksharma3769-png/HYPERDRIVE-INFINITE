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
  overlapStart: number;
  overlapEnd: number;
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
    overlapStart: t0,
    overlapEnd: t1,
  };
}

/**
 * Test horizontal and vertical collisions over the SAME depth-overlap time
 * interval. Sampling the ship's height only at the closest horizontal
 * approach misses descending jumps and sliding hazards.
 */
export interface SweptHazardInput extends SweptProximityInput {
  previousShipY: number;
  currentShipY: number;
  obstacleHeight: number;
  hitHalfWidth: number;
  shipBottomOffset: number;
}

export interface SweptHazardContact {
  hit: boolean;
  minHorizontalGap: number;
  firstContactTime: number | null;
}

export function sweptHazardContact(input: SweptHazardInput): SweptHazardContact | null {
  const proximity = sweptZoneProximity(input);
  if (!proximity) return null;
  const {
    previousObstacleX, currentObstacleX, previousShipX, currentShipX,
    previousShipY, currentShipY, obstacleHeight, hitHalfWidth, shipBottomOffset,
  } = input;
  if (![previousShipY, currentShipY, obstacleHeight, hitHalfWidth, shipBottomOffset]
    .every(Number.isFinite) || obstacleHeight < 0 || hitHalfWidth <= 0 ||
      shipBottomOffset < 0) return null;

  let start = proximity.overlapStart;
  let end = proximity.overlapEnd;

  // Horizontal overlap: -hitHalfWidth < obstacleX(t) - shipX(t) < hitHalfWidth.
  const initialGap = previousObstacleX - previousShipX;
  const slope = (currentObstacleX - currentShipX) - initialGap;
  if (Math.abs(slope) < 1e-8) {
    if (Math.abs(initialGap) >= hitHalfWidth) {
      return { hit: false, minHorizontalGap: proximity.minHorizontalGap, firstContactTime: null };
    }
  } else {
    const rootA = (-hitHalfWidth - initialGap) / slope;
    const rootB = (hitHalfWidth - initialGap) / slope;
    start = Math.max(start, Math.min(rootA, rootB));
    end = Math.min(end, Math.max(rootA, rootB));
  }

  // Vertical overlap: shipY(t) - shipBottomOffset <= obstacleHeight.
  const verticalSlope = currentShipY - previousShipY;
  const maxShipCenterY = obstacleHeight + shipBottomOffset;
  if (Math.abs(verticalSlope) < 1e-8) {
    if (previousShipY > maxShipCenterY) {
      return { hit: false, minHorizontalGap: proximity.minHorizontalGap, firstContactTime: null };
    }
  } else {
    const verticalThresholdTime = (maxShipCenterY - previousShipY) / verticalSlope;
    if (verticalSlope > 0) end = Math.min(end, verticalThresholdTime);
    else start = Math.max(start, verticalThresholdTime);
  }

  const hit = start < end && end >= 0 && start <= 1;
  return {
    hit,
    minHorizontalGap: proximity.minHorizontalGap,
    firstContactTime: hit ? Math.max(0, start) : null,
  };
}

